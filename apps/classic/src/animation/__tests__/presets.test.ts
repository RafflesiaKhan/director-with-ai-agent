import { expect, mock, test } from "bun:test";
import type { SceneTracks, TextElement } from "@/timeline/types";
import type { MediaTime } from "@/wasm";

// The real time module is WebAssembly that bun's test runner cannot load;
// a millisecond-tick stand-in keeps these pure calculations testable.
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => 1000,
	mediaTimeFromSeconds: ({ seconds }: { seconds: number }) =>
		Math.round(seconds * 1000),
	mediaTimeToSeconds: ({ time }: { time: number }) => time / 1000,
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	roundToFrame: () => 0,
	snappedSeekTime: () => 0,
}));
const { mediaTimeFromSeconds, mediaTimeToSeconds } = await import("@/wasm");
const { TEXT_PRESETS, textPresetElement } = await import("@/text/presets");
const {
	ANIMATION_PRESETS,
	buildAnimationPresetKeyframes,
	buildClipMotionKeyframes,
	buildCutTransitionKeyframes,
	clipMotionKeyframes,
	cutStatus,
	edgeKeyframes,
	previewWindow,
	visualElementRefs,
} = await import("../presets");

const zero = 0 as MediaTime;
const canvas = { width: 1920, height: 1080 };
const text: TextElement = {
	id: "text",
	name: "Text",
	type: "text",
	startTime: zero,
	duration: mediaTimeFromSeconds({ seconds: 4 }),
	trimStart: zero,
	trimEnd: zero,
	transform: { scaleX: 1, scaleY: 1, position: { x: 10, y: 20 }, rotate: 0 },
	opacity: 0.8,
	content: "Hello",
	color: "#ffffff",
	background: { enabled: false, color: "#000000" },
	fontSize: 40,
	fontFamily: "Arial",
	textAlign: "left",
	fontWeight: "normal",
	fontStyle: "normal",
	textDecoration: "none",
};
const tracks = {
	main: {
		id: "main",
		name: "Main",
		type: "video",
		elements: [],
		hidden: false,
		muted: false,
	},
	audio: [
		{
			id: "music",
			name: "Music",
			type: "audio",
			muted: false,
			elements: [{ ...text, id: "song", type: "audio" }],
		},
	],
	overlay: [
		{
			id: "titles",
			name: "Titles",
			type: "text",
			hidden: false,
			elements: [text],
		},
	],
} as unknown as SceneTracks;
const ref = { trackId: "titles", elementId: "text" };
const seconds = (time: MediaTime) =>
	Math.round(mediaTimeToSeconds({ time }) * 1000) / 1000;
const summary = (
	keyframes: { propertyPath: string; time: MediaTime; value: number }[],
) => keyframes.map((k) => [k.propertyPath, seconds(k.time), k.value]);
/** First and last keyframe of each property, in time order. */
const ends = (
	keyframes: { propertyPath: string; time: MediaTime; value: number }[],
) =>
	[...new Set(keyframes.map((k) => k.propertyPath))].flatMap((path) => {
		const sorted = summary(
			keyframes
				.filter((k) => k.propertyPath === path)
				.sort((a, b) => a.time - b.time),
		);
		return [sorted[0], sorted[sorted.length - 1]];
	});

test("fade in goes from hidden to the clip's own opacity over the chosen length", () => {
	const { keyframes, applied } = buildAnimationPresetKeyframes({
		tracks,
		selected: [ref],
		preset: "fade",
		edge: "in",
		seconds: 0.5,
		canvas,
	});
	expect(applied).toBe(1);
	expect(ends(keyframes)).toEqual([
		["opacity", 0, 0],
		["opacity", 0.5, 0.8],
	]);
	// Eased: most of the change happens early, then it settles.
	const quarter = keyframes.find((k) => seconds(k.time) === 0.125);
	expect(quarter?.value).toBeGreaterThan(0.8 * 0.25);
});

test("fade out sits at the end of the clip and reverses the motion", () => {
	const { keyframes } = buildAnimationPresetKeyframes({
		tracks,
		selected: [ref],
		preset: "fade",
		edge: "out",
		seconds: 1,
		canvas,
	});
	expect(ends(keyframes)).toEqual([
		["opacity", 3, 0.8],
		["opacity", 4, 0],
	]);
});

test("slide left enters from the right and leaves to the left, one canvas width away", () => {
	const enter = buildAnimationPresetKeyframes({
		tracks,
		selected: [ref],
		preset: "slide-left",
		edge: "in",
		seconds: 0.5,
		canvas,
	});
	expect(ends(enter.keyframes)).toEqual([
		["transform.positionX", 0, 10 + 1920],
		["transform.positionX", 0.5, 10],
	]);
	const leave = buildAnimationPresetKeyframes({
		tracks,
		selected: [ref],
		preset: "slide-left",
		edge: "out",
		seconds: 0.5,
		canvas,
	});
	expect(ends(leave.keyframes)).toEqual([
		["transform.positionX", 3.5, 10],
		["transform.positionX", 4, 10 - 1920],
	]);
});

test("pop overshoots both scales before settling, and never reaches zero", () => {
	const { keyframes } = buildAnimationPresetKeyframes({
		tracks,
		selected: [ref],
		preset: "pop",
		edge: "in",
		seconds: 1,
		canvas,
	});
	const x = summary(
		keyframes.filter((k) => k.propertyPath === "transform.scaleX"),
	);
	expect(x[0]).toEqual(["transform.scaleX", 0, 0.01]);
	expect(x).toContainEqual(["transform.scaleX", 0.7, 1.15]);
	expect(x[x.length - 1]).toEqual(["transform.scaleX", 1, 1]);
	expect(Math.max(...x.map(([, , value]) => value as number))).toBe(1.15);
	expect(
		keyframes.filter((k) => k.propertyPath === "transform.scaleY"),
	).toHaveLength(x.length);
});

test("length is capped at half the clip, and audio or missing clips are skipped", () => {
	const { keyframes, applied, skipped } = buildAnimationPresetKeyframes({
		tracks,
		selected: [
			ref,
			ref,
			{ trackId: "music", elementId: "song" },
			{ trackId: "titles", elementId: "missing" },
		],
		preset: "fade",
		edge: "in",
		seconds: 10,
		canvas,
	});
	expect(applied).toBe(1);
	expect(skipped).toBe(2);
	expect(Math.max(...keyframes.map((k) => seconds(k.time)))).toBe(2);
});

test("text presets use free fonts and place the lower third relative to the canvas", () => {
	expect(TEXT_PRESETS.length).toBeGreaterThanOrEqual(8);
	expect(new Set(TEXT_PRESETS.map((p) => p.id)).size).toBe(TEXT_PRESETS.length);
	const lower = TEXT_PRESETS.find((p) => p.id === "lower-third");
	if (!lower) throw new Error("missing lower third");
	expect(
		textPresetElement({ preset: lower, canvasSize: canvas }).transform
			?.position,
	).toEqual({ x: -480, y: 356 });
	expect(
		textPresetElement({
			preset: lower,
			canvasSize: { width: 1080, height: 1920 },
		}).transform?.position,
	).toEqual({ x: -270, y: 634 });
	const heading = textPresetElement({
		preset: TEXT_PRESETS[0],
		canvasSize: canvas,
	});
	expect(heading.transform).toBeUndefined();
	expect(heading.name).toBe("Heading");
});

test("every preset ends at the clip's own values when animating in", () => {
	const rotated = { ...text, transform: { ...text.transform, rotate: 5 } };
	const own = {
		opacity: 0.8,
		"transform.positionX": 10,
		"transform.positionY": 20,
		"transform.scaleX": 1,
		"transform.scaleY": 1,
		"transform.rotate": 5,
	} as Record<string, number>;
	for (const { id } of ANIMATION_PRESETS) {
		const { keyframes } = buildAnimationPresetKeyframes({
			tracks: {
				...tracks,
				overlay: [{ ...tracks.overlay[0], elements: [rotated] }],
			} as SceneTracks,
			selected: [ref],
			preset: id,
			edge: "in",
			seconds: 1,
			canvas,
		});
		expect(keyframes.length).toBeGreaterThan(0);
		for (const [path, , value] of ends(keyframes).filter(
			(_, index) => index % 2 === 1,
		))
			expect([id, path, value]).toEqual([id, path, own[path as string]]);
	}
});

test("new styles start from a visibly different pose", () => {
	const start = (preset: string, path: string) =>
		buildAnimationPresetKeyframes({
			tracks,
			selected: [ref],
			preset: preset as never,
			edge: "in",
			seconds: 1,
			canvas,
		}).keyframes.find((k) => k.propertyPath === path && seconds(k.time) === 0)
			?.value;
	expect(start("spin", "transform.rotate")).toBe(-360);
	expect(start("tumble", "transform.rotate")).toBe(-30);
	expect(start("stomp", "transform.scaleX")).toBe(1.6);
	expect(start("drop", "transform.positionY")).toBe(20 - 1080);
	expect(start("flip", "transform.scaleX")).toBe(0.01);
	expect(start("breathe", "transform.scaleX")).toBe(1.08);
	expect(start("drift", "transform.positionX")).toBe(10 - 96);
});

const withKeyframes = (times: number[]) =>
	({
		...text,
		animations: {
			bindings: {
				opacity: {
					path: "opacity",
					kind: "number",
					components: [{ key: "value", channelId: "o" }],
				},
			},
			channels: {
				o: {
					kind: "scalar",
					keys: times.map((time, index) => ({
						id: `k${index}`,
						time: mediaTimeFromSeconds({ seconds: time }),
						value: 1,
						segmentToNext: "linear",
						tangentMode: "auto",
					})),
				},
			},
		},
	}) as unknown as TextElement;

test("edge keyframes are the ones inside the In or Out window, not mid-clip ones", () => {
	const element = withKeyframes([0, 0.5, 2, 3.5, 4]);
	expect(
		edgeKeyframes({ element, edge: "in" }).map((k) => k.keyframeId),
	).toEqual(["k0", "k1"]);
	expect(
		edgeKeyframes({ element, edge: "out" }).map((k) => k.keyframeId),
	).toEqual(["k3", "k4"]);
});

test("applying an animation replaces the earlier one on the same edge", () => {
	const element = withKeyframes([0, 0.5, 2]);
	const { replaced } = buildAnimationPresetKeyframes({
		tracks: {
			...tracks,
			overlay: [{ ...tracks.overlay[0], elements: [element] }],
		} as SceneTracks,
		selected: [ref],
		preset: "rise",
		edge: "in",
		seconds: 0.5,
		canvas,
	});
	expect(replaced).toEqual([
		{ ...ref, propertyPath: "opacity", keyframeId: "k0" },
		{ ...ref, propertyPath: "opacity", keyframeId: "k1" },
	]);
});

const clip = (id: string, start: number, length = 2) => ({
	...text,
	id,
	type: "image",
	startTime: mediaTimeFromSeconds({ seconds: start }),
	duration: mediaTimeFromSeconds({ seconds: length }),
});
const sequence = {
	...tracks,
	main: {
		...tracks.main,
		elements: [clip("a", 0), clip("b", 2), clip("c", 5)],
	},
} as unknown as SceneTracks;

test("all clips lists picture clips and skips audio and caption (text) tracks", () => {
	expect(visualElementRefs(sequence)).toEqual([
		{ trackId: "main", elementId: "a" },
		{ trackId: "main", elementId: "b" },
		{ trackId: "main", elementId: "c" },
	]);
});

test("back-to-back captions on a text track are not cuts", () => {
	const captions = {
		...sequence,
		main: { ...tracks.main, elements: [] },
		overlay: [
			{
				...tracks.overlay[0],
				elements: [clip("t1", 0), clip("t2", 2)].map((item) => ({
					...item,
					type: "text",
				})),
			},
		],
	} as unknown as SceneTracks;
	expect(cutStatus(captions)).toEqual([]);
});

test("a cut transition splits its length between the outgoing and incoming clip", () => {
	const { keyframes, applied, skipped } = buildCutTransitionKeyframes({
		tracks: sequence,
		selected: [
			{ trackId: "main", elementId: "b" },
			{ trackId: "main", elementId: "c" },
			{ trackId: "main", elementId: "a" },
		],
		transition: "dip",
		seconds: 1,
		canvas,
	});
	// b follows a directly; c starts after a gap and a has nothing before it.
	expect(applied).toBe(1);
	expect(skipped).toBe(2);
	expect(ends(keyframes.filter((k) => k.elementId === "a"))).toEqual([
		["opacity", 1.5, 0.8],
		["opacity", 2, 0],
	]);
	expect(ends(keyframes.filter((k) => k.elementId === "b"))).toEqual([
		["opacity", 0, 0],
		["opacity", 0.5, 0.8],
	]);
});

test("the preview window covers the first chosen clip's animation, or its cut", () => {
	const b = [{ trackId: "main", elementId: "b" }];
	expect(
		previewWindow({ tracks: sequence, refs: b, kind: "in", seconds: 1 }),
	).toEqual({ start: 2, end: 3 });
	expect(
		previewWindow({ tracks: sequence, refs: b, kind: "out", seconds: 0.5 }),
	).toEqual({ start: 3.5, end: 4 });
	expect(
		previewWindow({ tracks: sequence, refs: b, kind: "cut", seconds: 1 }),
	).toEqual({ start: 1.5, end: 2.5 });
	expect(
		previewWindow({ tracks: sequence, refs: [], kind: "in", seconds: 1 }),
	).toBeNull();
});

const inOverlay = (element: TextElement) =>
	({
		...tracks,
		overlay: [{ ...tracks.overlay[0], elements: [element] }],
	}) as SceneTracks;
const scaleChannel = (stops: [number, number][]) => ({
	kind: "scalar",
	keys: stops.map(([time, value], index) => ({
		id: `s${index}`,
		time: mediaTimeFromSeconds({ seconds: time }),
		value,
		segmentToNext: "linear",
		tangentMode: "auto",
	})),
});
/** A 4 s clip that slowly grows from 1x to 1.1x. */
const breathing = {
	...text,
	animations: {
		bindings: {
			"transform.scaleX": {
				path: "transform.scaleX",
				kind: "number",
				components: [{ key: "value", channelId: "x" }],
			},
			"transform.scaleY": {
				path: "transform.scaleY",
				kind: "number",
				components: [{ key: "value", channelId: "y" }],
			},
		},
		channels: {
			x: scaleChannel([
				[0, 1],
				[4, 1.1],
			]),
			y: scaleChannel([
				[0, 1],
				[4, 1.1],
			]),
		},
	},
} as unknown as TextElement;

test("clip motions run linearly across the whole clip", () => {
	const motion = (id: string) =>
		summary(
			buildClipMotionKeyframes({
				tracks,
				selected: [ref],
				motion: id as never,
				canvas,
			}).keyframes.sort(
				(a, b) =>
					a.propertyPath.localeCompare(b.propertyPath) || a.time - b.time,
			),
		);
	expect(motion("breathe")).toEqual([
		["transform.scaleX", 0, 1],
		["transform.scaleX", 4, 1.1],
		["transform.scaleY", 0, 1],
		["transform.scaleY", 4, 1.1],
	]);
	expect(
		motion("zoom-out").filter(([path]) => path === "transform.scaleX"),
	).toEqual([
		["transform.scaleX", 0, 1.1],
		["transform.scaleX", 4, 1],
	]);
	expect(motion("pan-left")).toEqual([
		["transform.positionX", 0, 10 + 96],
		["transform.positionX", 4, 10 - 96],
		["transform.scaleX", 0, 1.12],
		["transform.scaleX", 4, 1.12],
		["transform.scaleY", 0, 1.12],
		["transform.scaleY", 4, 1.12],
	]);
});

test("a clip motion replaces earlier scale and position keyframes but keeps fades", () => {
	const faded = withKeyframes([0, 0.5]);
	const { replaced } = buildClipMotionKeyframes({
		tracks: inOverlay({
			...breathing,
			animations: {
				bindings: {
					...breathing.animations?.bindings,
					...faded.animations?.bindings,
				},
				channels: {
					...breathing.animations?.channels,
					...faded.animations?.channels,
				},
			},
		} as TextElement),
		selected: [ref],
		motion: "zoom-out",
		canvas,
	});
	expect(replaced.map((k) => k.propertyPath).sort()).toEqual([
		"transform.scaleX",
		"transform.scaleX",
		"transform.scaleY",
		"transform.scaleY",
	]);
});

test("an Out animation on a moving clip continues from where the motion is", () => {
	const { keyframes } = buildAnimationPresetKeyframes({
		tracks: inOverlay(breathing),
		selected: [ref],
		preset: "zoom",
		edge: "out",
		seconds: 1,
		canvas,
	});
	const x = summary(
		keyframes
			.filter((k) => k.propertyPath === "transform.scaleX")
			.sort((a, b) => a.time - b.time),
	);
	expect(x[0].slice(0, 2)).toEqual(["transform.scaleX", 3]);
	expect(x[0][2]).toBeCloseTo(1.075, 6);
	expect(x[x.length - 1][1]).toBe(4);
	expect(x[x.length - 1][2]).toBeCloseTo(1.075 * 0.5, 6);
});

test("cut status lists each cut and whether both sides are animated", () => {
	const animated = (id: string, start: number, times: number[]) => ({
		...withKeyframes(times),
		id,
		type: "image",
		startTime: mediaTimeFromSeconds({ seconds: start }),
		duration: mediaTimeFromSeconds({ seconds: 2 }),
	});
	const status = cutStatus({
		...sequence,
		main: {
			...tracks.main,
			elements: [
				animated("a", 0, [1.5, 2]),
				animated("b", 2, [0, 0.5]),
				clip("c", 4),
				clip("d", 7),
			],
		},
	} as unknown as SceneTracks);
	expect(
		status.map(({ incoming, hasTransition, at }) => [
			incoming.elementId,
			at,
			hasTransition,
		]),
	).toEqual([
		["b", 2, true],
		["c", 4, false],
	]);
});

test("removing a motion keeps In and Out animations", () => {
	const element = {
		...breathing,
		animations: {
			...breathing.animations,
			channels: {
				x: scaleChannel([
					[0, 0.5],
					[0.25, 0.9],
					[0.5, 1],
					[4, 1.1],
				]),
				y: scaleChannel([
					[0, 1],
					[4, 1.1],
				]),
			},
		},
	} as unknown as TextElement;
	expect(
		clipMotionKeyframes(element)
			.map((k) => k.keyframeId)
			.sort(),
	).toEqual(["s0", "s1", "s3"]);
	expect(
		previewWindow({
			tracks: inOverlay(breathing),
			refs: [ref],
			kind: "motion",
			seconds: 3,
		}),
	).toEqual({ start: 0, end: 3 });
});
