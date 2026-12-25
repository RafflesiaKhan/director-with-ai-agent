import type { LibraryGrade } from "@/openfilm-library/types";

/** One colour filter to run on a picture; `key` names the filter and its strength. */
export interface GradeStep {
	key: string;
	filter: string;
	/** 0 leaves the picture alone, 1 is the whole filter. */
	strength: number;
}

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
const LUMA = [0.2126, 0.7152, 0.0722];
const CURVE_SIZE = 1024;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
const lerp = (from: number, to: number, share: number) =>
	from + (to - from) * share;

function curveAt(points: ArrayLike<number> | undefined, value: number) {
	if (!points?.length) return value;
	const place = clamp01(value) * (points.length - 1);
	const index = Math.min(points.length - 2, Math.floor(place));
	return lerp(points[index], points[index + 1], place - index);
}

/** A grade at a strength: colour mix, saturation, then the shared and per-colour curves. */
export function resolveGrade(grade: LibraryGrade, strength: number) {
	const curve = (own?: number[]) =>
		Float32Array.from({ length: CURVE_SIZE }, (_, index) => {
			const value = index / (CURVE_SIZE - 1);
			const graded = curveAt(own, curveAt(grade.all, value));
			return clamp01(lerp(value, graded, strength));
		});
	return {
		mix: IDENTITY.map((value, index) =>
			lerp(value, grade.mix?.[index] ?? value, strength),
		),
		sat: lerp(1, grade.sat ?? 1, strength),
		curves: [curve(grade.r), curve(grade.g), curve(grade.b)],
	};
}
export type ResolvedGrade = ReturnType<typeof resolveGrade>;

/** What the shader does to one colour, as plain numbers; the tests compare against this. */
export function gradeColor({ mix, sat, curves }: ResolvedGrade, rgb: number[]) {
	const mixed = [0, 4, 8].map(
		(row) =>
			mix[row] * rgb[0] +
			mix[row + 1] * rgb[1] +
			mix[row + 2] * rgb[2] +
			mix[row + 3],
	);
	const gray = mixed.reduce((sum, value, i) => sum + value * LUMA[i], 0);
	return mixed.map((value, i) =>
		curveAt(curves[i], clamp01(lerp(gray, value, sat))),
	);
}

const VERTEX = `#version 300 es
out vec2 uv;
void main() {
	vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
	uv = vec2(p.x, 1. - p.y);
	gl_Position = vec4(p * 2. - 1., 0, 1);
}`;
const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D picture, curves;
uniform mat4 mixer;
uniform float saturation;
in vec2 uv;
out vec4 result;
float curve(float value, int row) {
	float place = value * ${CURVE_SIZE - 1}.;
	float index = min(floor(place), ${CURVE_SIZE - 2}.);
	return mix(texelFetch(curves, ivec2(int(index), row), 0).r,
		texelFetch(curves, ivec2(int(index) + 1, row), 0).r, place - index);
}
void main() {
	vec4 pixel = texture(picture, uv);
	if (pixel.a == 0.) { result = vec4(0); return; }
	vec3 color = (mixer * vec4(pixel.rgb / pixel.a, 1.)).rgb;
	float gray = dot(color, vec3(${LUMA.join(",")}));
	color = clamp(mix(vec3(gray), color, saturation), 0., 1.);
	color = vec3(curve(color.r, 0), curve(color.g, 1), curve(color.b, 2));
	result = vec4(color * pixel.a, pixel.a);
}`;

function createGrader() {
	const canvas = new OffscreenCanvas(2, 2);
	const gl = canvas.getContext("webgl2", { premultipliedAlpha: true });
	if (!gl) throw new Error("Colour filters need WebGL 2 in this browser.");
	const program = gl.createProgram();
	for (const [type, source] of [
		[gl.VERTEX_SHADER, VERTEX],
		[gl.FRAGMENT_SHADER, FRAGMENT],
	] as const) {
		const shader = gl.createShader(type);
		if (!shader) throw new Error("Could not prepare the colour filter.");
		gl.shaderSource(shader, source);
		gl.compileShader(shader);
		if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
			throw new Error(gl.getShaderInfoLog(shader) ?? "Colour filter failed.");
		gl.attachShader(program, shader);
	}
	gl.linkProgram(program);
	// biome-ignore lint/correctness/useHookAtTopLevel: a WebGL call, not a React hook
	gl.useProgram(program);
	const uniform = (name: string) => gl.getUniformLocation(program, name);
	const texture = (unit: number) => {
		gl.activeTexture(gl.TEXTURE0 + unit);
		gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
		for (const name of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER])
			gl.texParameteri(gl.TEXTURE_2D, name, gl.NEAREST);
		for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T])
			gl.texParameteri(gl.TEXTURE_2D, name, gl.CLAMP_TO_EDGE);
	};
	texture(0);
	texture(1);
	gl.uniform1i(uniform("picture"), 0);
	gl.uniform1i(uniform("curves"), 1);
	const mixer = uniform("mixer");
	const saturation = uniform("saturation");
	let current = "";

	return {
		isLost: () => gl.isContextLost(),
		/** The graded picture. The canvas is reused: copy or upload it before the next call. */
		run(
			source: OffscreenCanvas | HTMLCanvasElement,
			key: string,
			grade: () => ResolvedGrade,
		) {
			if (key !== current) {
				const { mix: m, sat, curves } = grade();
				const table = new Float32Array(CURVE_SIZE * 3);
				for (const [row, curve] of curves.entries())
					table.set(curve, row * CURVE_SIZE);
				gl.activeTexture(gl.TEXTURE1);
				gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
				gl.texImage2D(
					gl.TEXTURE_2D,
					0,
					gl.R32F,
					CURVE_SIZE,
					3,
					0,
					gl.RED,
					gl.FLOAT,
					table,
				);
				gl.uniform1f(saturation, sat);
				gl.uniformMatrix4fv(
					mixer,
					false,
					[0, 1, 2, 3].flatMap((column) => [
						m[column],
						m[4 + column],
						m[8 + column],
						column === 3 ? 1 : 0,
					]),
				);
				current = key;
			}
			if (canvas.width !== source.width || canvas.height !== source.height) {
				canvas.width = source.width;
				canvas.height = source.height;
				gl.viewport(0, 0, canvas.width, canvas.height);
			}
			gl.activeTexture(gl.TEXTURE0);
			gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
			gl.texImage2D(
				gl.TEXTURE_2D,
				0,
				gl.RGBA,
				gl.RGBA,
				gl.UNSIGNED_BYTE,
				source,
			);
			gl.drawArrays(gl.TRIANGLES, 0, 3);
			return canvas;
		},
	};
}

let grader: ReturnType<typeof createGrader> | null = null;

/** Runs the filters in order and returns a new canvas; the source is left as it was. */
export function gradeCanvas(
	source: OffscreenCanvas | HTMLCanvasElement,
	steps: GradeStep[],
	findGrade: (filter: string) => LibraryGrade | undefined,
): OffscreenCanvas {
	const result = new OffscreenCanvas(source.width, source.height);
	const context = result.getContext("2d");
	if (!context) throw new Error("Could not prepare the colour filter.");
	let from = source;
	for (const { key, filter, strength } of steps) {
		const grade = findGrade(filter);
		// A filter that a later library no longer has leaves the picture as it is.
		if (!grade) continue;
		if (!grader || grader.isLost()) grader = createGrader();
		const graded = grader.run(from, key, () => resolveGrade(grade, strength));
		context.clearRect(0, 0, result.width, result.height);
		context.drawImage(graded, 0, 0);
		from = result;
	}
	if (from === source) context.drawImage(source, 0, 0);
	return result;
}
