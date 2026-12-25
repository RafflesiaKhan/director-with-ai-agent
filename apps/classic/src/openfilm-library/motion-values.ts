/** One animated property: fractions of the motion's length paired with values. */
export type MotionStops = [number, number][];

/**
 * What a motion changes, as our editor's own values. Distances are shares of the frame's
 * width and height, or of the text size for text motions; blur is in pixels of a 1920-wide frame.
 */
export interface MotionTracks {
	x?: MotionStops;
	y?: MotionStops;
	scaleX?: MotionStops;
	scaleY?: MotionStops;
	rotate?: MotionStops;
	opacity?: MotionStops;
	blur?: MotionStops;
}

export interface MotionValues {
	seconds: number;
	/** Control points of the CSS easing between two stops. */
	ease: [number, number, number, number];
	tracks: MotionTracks;
}

const REST: Record<keyof MotionTracks, number> = {
	x: 0,
	y: 0,
	scaleX: 1,
	scaleY: 1,
	rotate: 0,
	opacity: 1,
	blur: 0,
};

const EASES: Record<string, MotionValues["ease"]> = {
	linear: [0, 0, 1, 1],
	ease: [0.25, 0.1, 0.25, 1],
	"ease-in": [0.42, 0, 1, 1],
	"ease-out": [0, 0, 0.58, 1],
	"ease-in-out": [0.42, 0, 0.58, 1],
};

export function parseEase(value: string): MotionValues["ease"] | null {
	if (EASES[value]) return EASES[value];
	const points = value.match(/^cubic-bezier\(([^)]+)\)$/)?.[1].split(",");
	const numbers = points?.map(Number);
	return numbers?.length === 4 && numbers.every(Number.isFinite)
		? (numbers as MotionValues["ease"])
		: null;
}

function parseDistance(value: string, unit: "vw" | "vh"): number | null {
	if (value === "0") return 0;
	const match = value.match(/^(-?[\d.]+)(vw|vh|em)$/);
	if (!match) return null;
	if (match[2] === "em") return Number(match[1]);
	return match[2] === unit ? Number(match[1]) / 100 : null;
}

/** One CSS declaration as our values, or null when the editor has no such setting. */
function parseDeclaration(
	property: string,
	value: string,
): Partial<Record<keyof MotionTracks, number>> | null {
	const parts = value.split(/\s+/);
	switch (property) {
		case "opacity":
			return { opacity: Number(value) };
		case "scale":
			return {
				scaleX: Number(parts[0]),
				scaleY: Number(parts[1] ?? parts[0]),
			};
		case "translate": {
			const x = parseDistance(parts[0], "vw");
			const y = parseDistance(parts[1] ?? "0", "vh");
			return x === null || y === null ? null : { x, y };
		}
		case "rotate": {
			// A turn about an upright or level axis looks like a squeeze.
			const axis = parts.length === 2 ? parts[0] : null;
			const degrees = parts[parts.length - 1].match(/^(-?[\d.]+)deg$/);
			if (!degrees) return null;
			if (!axis) return { rotate: Number(degrees[1]) };
			const share = Math.abs(Math.cos((Number(degrees[1]) * Math.PI) / 180));
			const squeeze = Number(share.toFixed(4));
			return axis === "y" ? { scaleX: squeeze } : { scaleY: squeeze };
		}
		case "filter": {
			const blur = value.match(/^blur\(([\d.]+)px\)$/);
			return blur ? { blur: Number(blur[1]) } : null;
		}
		default:
			return null;
	}
}

/** A CSS keyframe body as our values; null when any part of it has no matching setting. */
export function parseMotion({
	body,
	ease,
	seconds,
}: {
	body: string;
	ease: string;
	seconds: number;
}): MotionValues | null {
	const curve = parseEase(ease);
	if (!curve) return null;
	const tracks: MotionTracks = {};
	for (const [, selectors, block] of body.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
		const times = selectors.split(",").map((selector) => {
			const name = selector.trim();
			return name === "from"
				? 0
				: name === "to"
					? 1
					: Number.parseFloat(name) / 100;
		});
		for (const declaration of block.split(";")) {
			if (!declaration.trim()) continue;
			const colon = declaration.indexOf(":");
			const values = parseDeclaration(
				declaration.slice(0, colon).trim(),
				declaration.slice(colon + 1).trim(),
			);
			if (!values) return null;
			for (const [name, value] of Object.entries(values)) {
				if (!Number.isFinite(value)) return null;
				const key = name as keyof MotionTracks;
				tracks[key] = [
					...(tracks[key] ?? []),
					...times.map((time): [number, number] => [time, value]),
				];
			}
		}
	}
	for (const [name, stops] of Object.entries(tracks)) {
		const key = name as keyof MotionTracks;
		// A side the CSS leaves out is the clip at rest.
		if (!stops.some(([time]: [number, number]) => time === 0))
			stops.push([0, REST[key]]);
		if (!stops.some(([time]: [number, number]) => time === 1))
			stops.push([1, REST[key]]);
		stops.sort((a: [number, number], b: [number, number]) => a[0] - b[0]);
		if (stops.every(([, value]: [number, number]) => value === REST[key]))
			delete tracks[key];
	}
	return Object.keys(tracks).length ? { seconds, ease: curve, tracks } : null;
}

/** The eased share of the way at a share of the time, on a CSS cubic curve. */
export function easeAt(
	[x1, y1, x2, y2]: MotionValues["ease"],
	time: number,
): number {
	const curve = (a: number, b: number, t: number) =>
		3 * a * t * (1 - t) ** 2 + 3 * b * t ** 2 * (1 - t) + t ** 3;
	let low = 0;
	let high = 1;
	for (let step = 0; step < 20; step++) {
		const middle = (low + high) / 2;
		if (curve(x1, x2, middle) < time) low = middle;
		else high = middle;
	}
	return curve(y1, y2, (low + high) / 2);
}

/** In-between stops, so straight keyframes follow the easing curve. */
export function easedStops(
	stops: MotionStops,
	ease: MotionValues["ease"],
	steps: number,
): MotionStops {
	const straight = ease[0] === ease[1] && ease[2] === ease[3];
	const count = straight ? 1 : steps;
	const result: MotionStops = [stops[0]];
	for (let index = 1; index < stops.length; index++) {
		const [startAt, from] = stops[index - 1];
		const [endAt, to] = stops[index];
		if (from === to) {
			result.push([endAt, to]);
			continue;
		}
		for (let step = 1; step <= count; step++) {
			const share = step / count;
			result.push([
				startAt + (endAt - startAt) * share,
				step === count ? to : from + (to - from) * easeAt(ease, share),
			]);
		}
	}
	return result;
}
