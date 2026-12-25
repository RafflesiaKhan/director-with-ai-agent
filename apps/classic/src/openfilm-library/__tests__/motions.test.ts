import { expect, mock, test } from "bun:test";
import type { SceneTracks, TimelineElement } from "@/timeline/types";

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
const { resolveEffectParamsAtTime } = await import(
	"@/animation/effect-param-channel"
);
const {
	ANIMATION_PRESETS,
	clipMotionKeyframes,
	CLIP_MOTIONS,
	CUT_TRANSITIONS,
	hasClipMotion,
	hasEdgeAnimation,
} = await import("@/animation/presets");
const { resolveOpacityAtTime } = await import("@/animation/values");
const { resolveTransformAtTime } = await import("@/rendering/animation-values");
const { TEXT_PRESETS } = await import("@/text/presets");
const { findVisual, visualsOf } = await import("../catalogue");
const { applyMotion, applyMove, clearMotionBlur } = await import("../motions");
const { libraryTextPresets } = await import("../text-styles");

const canvas = { width: 1000, height: 900 };
const clip = (id: string, startTime: number, patch = {}) => ({
	id,
	type: "image",
	name: id,
	mediaId: "m",
	startTime,
	duration: 4000,
	trimStart: 0,
	trimEnd: 0,
	transform: { scaleX: 2, scaleY: 2, rotate: 0, position: { x: 10, y: 20 } },
	opacity: 0.8,
	...patch,
});
const scene = (...elements: ReturnType<typeof clip>[]) =>
	({
		main: { id: "main", type: "video", elements },
		overlay: [],
		audio: [],
	}) as unknown as SceneTracks;
const ref = (elementId: string) => ({ trackId: "main", elementId });
const motion = (id: string) => {
	const item = findVisual("clip-motion", id) ?? findVisual("text-motion", id);
	if (!item) throw new Error(id);
	return item;
};
const patched = (tracks: SceneTracks, updates: { elementId: string }[]) =>
	({
		...tracks,
		main: {
			...tracks.main,
			elements: tracks.main.elements.map((element) => ({
				...element,
				...(
					updates.find(({ elementId }) => elementId === element.id) as
						| { patch?: object }
						| undefined
				)?.patch,
			})),
		},
	}) as unknown as SceneTracks;
const at = (tracks: SceneTracks, id: string, localTime: number) => {
	const element = tracks.main.elements.find(
		(item: TimelineElement) => item.id === id,
	) as unknown as ReturnType<typeof clip> & {
		animations: never;
		effects?: { id: string; params: never }[];
	};
	const { animations } = element;
	const { position, ...transform } = resolveTransformAtTime({
		baseTransform: element.transform,
		animations,
		localTime,
	});
	return {
		...transform,
		...position,
		opacity: resolveOpacityAtTime({
			baseOpacity: element.opacity,
			animations,
			localTime,
		}),
		blur: (element.effects ?? []).map(
			(effect) =>
				resolveEffectParamsAtTime({
					effectId: effect.id,
					params: effect.params,
					animations,
					localTime,
				}).intensity,
		),
	};
};
const rest = { scaleX: 2, scaleY: 2, rotate: 0, x: 10, y: 20, opacity: 0.8 };

test("an In motion starts where OpenFilm's does and ends with the clip at rest", () => {
	const tracks = scene(clip("a", 0));
	const updates = applyMotion({
		tracks,
		selected: [ref("a")],
		item: motion("animation/in-whip"),
		seconds: 0.5,
		canvas,
	});
	const after = patched(tracks, updates);
	expect(at(after, "a", 0)).toMatchObject({ x: -290, opacity: 0, blur: [90] });
	expect(at(after, "a", 500)).toEqual({ ...rest, blur: [0] });
	expect(at(after, "a", 3000)).toEqual({ ...rest, blur: [0] });
});

test("an Out motion leaves from rest", () => {
	const tracks = scene(clip("a", 0));
	const after = patched(
		tracks,
		applyMotion({
			tracks,
			selected: [ref("a")],
			item: motion("animation/out-blur"),
			seconds: 1,
			canvas,
		}),
	);
	expect(at(after, "a", 2900)).toEqual({ ...rest, blur: [0] });
	expect(at(after, "a", 4000)).toMatchObject({ opacity: 0, blur: [100] });
});

test("applying again replaces, and removing leaves no blur or keyframes behind", () => {
	const tracks = scene(clip("a", 0));
	const apply = (from: SceneTracks, id: string) =>
		patched(
			from,
			applyMotion({
				tracks: from,
				selected: [ref("a")],
				item: motion(id),
				seconds: 0.5,
				canvas,
			}),
		);
	const twice = apply(apply(tracks, "animation/in-blur"), "animation/in-whip");
	const element = twice.main.elements[0] as { effects?: unknown[] };
	expect(element.effects).toHaveLength(1);
	expect(at(twice, "a", 0).blur).toEqual([90]);
	const cleared = patched(twice, clearMotionBlur(twice, [ref("a")], "in"));
	expect(at(cleared, "a", 0).blur).toEqual([]);
	expect(JSON.stringify(cleared)).not.toContain("openfilm-in:");
	expect(clearMotionBlur(tracks, [ref("a")], "in")).toEqual([]);
});

test("a loop runs between In and Out, is seen as clip motion and starts from rest", () => {
	const tracks = scene(clip("a", 0));
	const step = (from: SceneTracks, id: string) =>
		patched(
			from,
			applyMotion({
				tracks: from,
				selected: [ref("a")],
				item: motion(id),
				seconds: 0.5,
				canvas,
			}),
		);
	const looped = step(tracks, "animation/loop-float");
	const [element] = looped.main.elements;
	expect(hasClipMotion(element)).toBe(true);
	expect(hasEdgeAnimation({ element, edge: "in" })).toBe(false);
	expect(at(looped, "a", 0)).toMatchObject(rest);
	expect(at(looped, "a", 1000).y).toBe(-2);
	const both = step(step(tracks, "animation/in-rise"), "animation/loop-float");
	expect(at(both, "a", 0)).toMatchObject({ y: 290, opacity: 0 });
	expect(at(both, "a", 500)).toMatchObject(rest);
	const count = clipMotionKeyframes(looped.main.elements[0]).length;
	const again = step(looped, "animation/loop-float");
	expect(clipMotionKeyframes(again.main.elements[0])).toHaveLength(count);
});

test("a fast shake on a very long clip does not fill the project", () => {
	const tracks = scene(clip("a", 0, { duration: 1_200_000 }));
	const after = patched(
		tracks,
		applyMotion({
			tracks,
			selected: [ref("a")],
			item: motion("animation/loop-shake"),
			canvas,
		}),
	);
	expect(
		clipMotionKeyframes(after.main.elements[0]).length,
	).toBeLessThanOrEqual(1200);
});

test("text motions move by the size of the words and leave other clips alone", () => {
	const tracks = scene(
		clip("a", 0),
		clip("t", 4000, { type: "text", fontSize: 9 }),
	);
	const updates = applyMotion({
		tracks,
		selected: [ref("a"), ref("t")],
		item: motion("text/in-rise"),
		canvas,
	});
	expect(updates.map(({ elementId }) => elementId)).toEqual(["t"]);
	// 9 units on a 900-high frame are 90 px, and Rise starts a fifth of that lower.
	expect(at(patched(tracks, updates), "t", 0).y).toBe(38);
});

test("a move changes both sides of every chosen cut", () => {
	const tracks = scene(clip("a", 0), clip("b", 4000), clip("c", 8000));
	const item = findVisual("move", "transition/cut-whip-left");
	if (!item) throw new Error("missing");
	const { updates, incoming } = applyMove({
		tracks,
		selected: [ref("a"), ref("b"), ref("c")],
		item,
		seconds: 0.5,
		canvas,
	});
	expect(incoming.map(({ elementId }) => elementId)).toEqual(["b", "c"]);
	const after = patched(tracks, updates);
	expect(at(after, "a", 4000)).toMatchObject({ x: -140, blur: [100] });
	expect(at(after, "b", 0).x).toBe(160);
	expect(at(after, "b", 2000)).toMatchObject(rest);
	expect(at(after, "b", 4000).x).toBe(-140);
	expect(at(after, "c", 4000)).toMatchObject(rest);
});

test("every imported motion can be applied, and what we had is still there", () => {
	const tracks = scene(clip("t", 0, { type: "text", fontSize: 9 }));
	const items = [...visualsOf("clip-motion"), ...visualsOf("text-motion")];
	for (const item of items)
		expect(
			applyMotion({ tracks, selected: [ref("t")], item, canvas }),
		).toHaveLength(1);
	expect(items.length).toBe(40);
	expect(visualsOf("move")).toHaveLength(14);
	expect(ANIMATION_PRESETS).toHaveLength(15);
	expect(CLIP_MOTIONS).toHaveLength(4);
	expect(CUT_TRANSITIONS).toHaveLength(4);
	expect(TEXT_PRESETS.map(({ id }) => id)).toContain("lower-third");
	const styles = libraryTextPresets(900);
	expect(styles.length).toBe(35);
	expect(new Set(styles.map(({ id }) => id)).size).toBe(styles.length);
});
