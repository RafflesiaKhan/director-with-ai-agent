import { getElementKeyframes } from "@/animation/keyframe-query";
import { MIN_TRANSFORM_SCALE } from "@/animation/transform";
import { resolveNumberAtTime } from "@/animation/values";
import type {
	AnimationNumericPropertyPath,
	AnimationPath,
	ElementAnimations,
} from "@/animation/types";
import { isVisualElement } from "@/timeline/element-utils";
import { findTrackInSceneTracks } from "@/timeline/track-element-update";
import type {
	ElementRef,
	SceneTracks,
	TimelineElement,
	VisualElement,
} from "@/timeline/types";
import {
	type MediaTime,
	mediaTimeFromSeconds,
	mediaTimeToSeconds,
} from "@/wasm";

export type AnimationEdge = "in" | "out";
export type AnimationPresetId =
	| "fade"
	| "rise"
	| "zoom"
	| "pop"
	| "slide-left"
	| "slide-right"
	| "slide-up"
	| "slide-down"
	| "breathe"
	| "drift"
	| "tumble"
	| "stomp"
	| "spin"
	| "drop"
	| "flip";

export const ANIMATION_PRESETS: { id: AnimationPresetId; name: string }[] = [
	{ id: "fade", name: "Fade" },
	{ id: "rise", name: "Rise" },
	{ id: "zoom", name: "Zoom" },
	{ id: "pop", name: "Pop" },
	{ id: "slide-left", name: "Slide left" },
	{ id: "slide-right", name: "Slide right" },
	{ id: "slide-up", name: "Slide up" },
	{ id: "slide-down", name: "Slide down" },
	{ id: "breathe", name: "Settle" },
	{ id: "drift", name: "Drift" },
	{ id: "tumble", name: "Tumble" },
	{ id: "stomp", name: "Stomp" },
	{ id: "spin", name: "Spin" },
	{ id: "drop", name: "Drop" },
	{ id: "flip", name: "Flip" },
];

/** Properties the presets animate; replacing or removing an animation clears only these. */
const ANIMATED_PATHS: AnimationPath[] = [
	"opacity",
	"transform.positionX",
	"transform.positionY",
	"transform.scaleX",
	"transform.scaleY",
	"transform.rotate",
];
/** The longest In or Out the panel offers; keyframes this close to an edge belong to its animation. */
export const MAX_ANIMATION_SECONDS = 1.5;

/** Marks what an OpenFilm motion added, so it can be told apart, replaced and removed. */
export const LIBRARY_LOOP_PREFIX = "openfilm-loop:";
export const LIBRARY_BLUR_PREFIX: Record<AnimationEdge, string> = {
	in: "openfilm-in:",
	out: "openfilm-out:",
};
/** The blur an OpenFilm In or Out motion put on a clip. */
export function hasLibraryBlur(element: TimelineElement, edge: AnimationEdge) {
	return (
		"effects" in element &&
		(element.effects ?? []).some(({ id }) =>
			id.startsWith(LIBRARY_BLUR_PREFIX[edge]),
		)
	);
}

export interface PresetKeyframeRef extends ElementRef {
	propertyPath: AnimationPath;
	keyframeId: string;
}

export interface PresetKeyframe {
	trackId: string;
	elementId: string;
	propertyPath: AnimationPath;
	time: MediaTime;
	value: number;
	interpolation: "linear";
}

/** A value track: fractions of the animation window (0 = start of the "in" motion) paired with values. */
type Stops = [number, number][];

function presetStops({
	preset,
	base,
	canvas,
}: {
	preset: AnimationPresetId;
	base: {
		opacity: number;
		x: number;
		y: number;
		scaleX: number;
		scaleY: number;
		rotate: number;
	};
	canvas: { width: number; height: number };
}): Partial<Record<AnimationPath, Stops>> {
	const hidden = 0;
	const fade: Stops = [
		[0, hidden],
		[1, base.opacity],
	];
	const scaleFrom = (factor: number, axis: "scaleX" | "scaleY"): Stops => [
		[0, Math.max(MIN_TRANSFORM_SCALE, base[axis] * factor)],
		[1, base[axis]],
	];
	const from = (offset: number, rest: number): Stops => [
		[0, rest + offset],
		[1, rest],
	];
	switch (preset) {
		case "fade":
			return { opacity: fade };
		case "rise":
			return {
				opacity: fade,
				"transform.positionY": [
					[0, base.y + Math.round(canvas.height * 0.08)],
					[1, base.y],
				],
			};
		case "zoom":
			return {
				opacity: fade,
				"transform.scaleX": scaleFrom(0.5, "scaleX"),
				"transform.scaleY": scaleFrom(0.5, "scaleY"),
			};
		case "pop": {
			const pop = (axis: "scaleX" | "scaleY"): Stops => [
				[0, Math.max(MIN_TRANSFORM_SCALE, base[axis] * 0.01)],
				[0.7, base[axis] * 1.15],
				[1, base[axis]],
			];
			return {
				"transform.scaleX": pop("scaleX"),
				"transform.scaleY": pop("scaleY"),
			};
		}
		// "Slide left" moves towards the left: it enters from the right and leaves to the left.
		case "slide-left":
		case "slide-right": {
			const sign = preset === "slide-left" ? 1 : -1;
			return {
				"transform.positionX": [
					[0, base.x + sign * canvas.width],
					[1, base.x],
				],
			};
		}
		case "slide-up":
		case "slide-down": {
			const sign = preset === "slide-up" ? 1 : -1;
			return {
				"transform.positionY": [
					[0, base.y + sign * canvas.height],
					[1, base.y],
				],
			};
		}
		case "breathe":
			return {
				opacity: fade,
				"transform.scaleX": scaleFrom(1.08, "scaleX"),
				"transform.scaleY": scaleFrom(1.08, "scaleY"),
			};
		case "drift":
			return {
				opacity: fade,
				"transform.positionX": from(-Math.round(canvas.width * 0.05), base.x),
			};
		case "tumble":
			return {
				opacity: fade,
				"transform.rotate": from(-30, base.rotate),
				"transform.scaleX": scaleFrom(0.6, "scaleX"),
				"transform.scaleY": scaleFrom(0.6, "scaleY"),
			};
		case "stomp": {
			const stomp = (axis: "scaleX" | "scaleY"): Stops => [
				[0, base[axis] * 1.6],
				[0.7, base[axis] * 0.95],
				[1, base[axis]],
			];
			return {
				opacity: [
					[0, hidden],
					[0.3, base.opacity],
					[1, base.opacity],
				],
				"transform.scaleX": stomp("scaleX"),
				"transform.scaleY": stomp("scaleY"),
			};
		}
		case "spin":
			return {
				opacity: fade,
				"transform.rotate": from(-360, base.rotate),
				"transform.scaleX": scaleFrom(0.3, "scaleX"),
				"transform.scaleY": scaleFrom(0.3, "scaleY"),
			};
		case "drop":
			return {
				"transform.positionY": [
					[0, base.y - canvas.height],
					[0.75, base.y + Math.round(canvas.height * 0.02)],
					[1, base.y],
				],
			};
		case "flip":
			return {
				"transform.scaleX": [
					[0, MIN_TRANSFORM_SCALE],
					[1, base.scaleX],
				],
			};
	}
}

/** Ease-out cubic: fast start, gentle settle. */
const ease = (t: number) => 1 - (1 - t) ** 3;
const EASED_STEPS = 4;

/** Adds in-between stops so linear keyframes follow an eased curve. */
function eased(stops: Stops): Stops {
	const result: Stops = [stops[0]];
	for (let index = 1; index < stops.length; index++) {
		const [startAt, startValue] = stops[index - 1];
		const [endAt, endValue] = stops[index];
		for (let step = 1; step <= EASED_STEPS; step++) {
			const t = step / EASED_STEPS;
			result.push([
				startAt + (endAt - startAt) * t,
				step === EASED_STEPS
					? endValue
					: startValue + (endValue - startValue) * ease(t),
			]);
		}
	}
	return result;
}

export function withoutKeyframes(
	animations: ElementAnimations | undefined,
	removed: { keyframeId: string }[],
): ElementAnimations | undefined {
	if (!animations || removed.length === 0) return animations;
	const ids = new Set(removed.map((keyframe) => keyframe.keyframeId));
	return {
		...animations,
		channels: Object.fromEntries(
			Object.entries(animations.channels).map(([id, channel]) => [
				id,
				channel && {
					...channel,
					keys: (channel.keys as { id: string }[]).filter(
						(key) => !ids.has(key.id),
					),
				},
			]),
		) as ElementAnimations["channels"],
	};
}

/** The clip's values at a moment, ignoring keyframes about to be replaced. */
export function restingValues({
	element,
	removed,
	seconds,
}: {
	element: VisualElement;
	removed: { keyframeId: string }[];
	seconds: number;
}) {
	const animations = withoutKeyframes(element.animations, removed);
	const localTime = mediaTimeFromSeconds({ seconds });
	const at = (propertyPath: AnimationNumericPropertyPath, baseValue: number) =>
		resolveNumberAtTime({ baseValue, animations, propertyPath, localTime });
	return {
		opacity: at("opacity", element.opacity),
		x: at("transform.positionX", element.transform.position.x),
		y: at("transform.positionY", element.transform.position.y),
		scaleX: at("transform.scaleX", element.transform.scaleX),
		scaleY: at("transform.scaleY", element.transform.scaleY),
		rotate: at("transform.rotate", element.transform.rotate),
	};
}

function findElement(tracks: SceneTracks, ref: ElementRef) {
	return findTrackInSceneTracks({
		tracks,
		trackId: ref.trackId,
	})?.elements.find((item) => item.id === ref.elementId);
}

/** Preset-animated keyframes inside a clip's In or Out window. */
export function edgeKeyframes({
	element,
	edge,
}: {
	element: TimelineElement;
	edge: AnimationEdge;
}): { propertyPath: AnimationPath; keyframeId: string }[] {
	const clipSeconds = mediaTimeToSeconds({ time: element.duration });
	const window = Math.min(MAX_ANIMATION_SECONDS, clipSeconds / 2);
	const epsilon = 0.001;
	return getElementKeyframes({ animations: element.animations })
		.filter(
			(keyframe) =>
				ANIMATED_PATHS.includes(keyframe.propertyPath) &&
				!keyframe.id.startsWith(LIBRARY_LOOP_PREFIX),
		)
		.filter((keyframe) => {
			const at = mediaTimeToSeconds({ time: keyframe.time });
			return edge === "in"
				? at <= window + epsilon
				: at >= clipSeconds - window - epsilon;
		})
		.map((keyframe) => ({
			propertyPath: keyframe.propertyPath,
			keyframeId: keyframe.id,
		}))
		.filter(
			// A lone keyframe at the edge is the end of a slow clip motion, not an In/Out animation.
			(keyframe, _, all) =>
				all.filter((other) => other.propertyPath === keyframe.propertyPath)
					.length >= 2,
		);
}

/** Picture tracks only: "all clips" and "all cuts" leave caption (text) tracks alone. */
function pictureTracks(tracks: SceneTracks) {
	return [tracks.main, ...tracks.overlay].filter(
		(track) => track.type !== "text",
	);
}

export function visualElementRefs(tracks: SceneTracks): ElementRef[] {
	return pictureTracks(tracks).flatMap((track) =>
		track.elements
			.filter((element) => isVisualElement(element))
			.map((element) => ({ trackId: track.id, elementId: element.id })),
	);
}

/**
 * Builds keyframes that animate each selected visual clip in (at its start) or out
 * (at its end). "Out" plays the same motion in reverse and continues the movement,
 * so "Slide left" out leaves towards the left. Audio clips are skipped.
 */
export function buildAnimationPresetKeyframes({
	tracks,
	selected,
	preset,
	edge,
	seconds,
	canvas,
}: {
	tracks: SceneTracks;
	selected: ElementRef[];
	preset: AnimationPresetId;
	edge: AnimationEdge;
	seconds: number;
	canvas: { width: number; height: number };
}): {
	keyframes: PresetKeyframe[];
	replaced: PresetKeyframeRef[];
	skipped: number;
	applied: number;
} {
	const keyframes: PresetKeyframe[] = [];
	const replaced: PresetKeyframeRef[] = [];
	let skipped = 0;
	let applied = 0;
	const seen = new Set<string>();
	for (const ref of selected) {
		const key = `${ref.trackId}:${ref.elementId}`;
		if (seen.has(key)) continue;
		seen.add(key);
		const element = findElement(tracks, ref);
		if (!element || !isVisualElement(element)) {
			skipped++;
			continue;
		}
		const clipSeconds = mediaTimeToSeconds({ time: element.duration });
		const length = Math.min(seconds, clipSeconds / 2);
		if (length <= 0) {
			skipped++;
			continue;
		}
		const earlier = edgeKeyframes({ element, edge });
		for (const keyframe of earlier) replaced.push({ ...ref, ...keyframe });
		const start = edge === "in" ? 0 : clipSeconds - length;
		// Rest where the animation meets the rest of the clip, so it joins any slow motion smoothly.
		const rest = restingValues({
			element,
			removed: earlier,
			seconds: edge === "in" ? start + length : start,
		});
		const stops = presetStops({ preset, base: rest, canvas });
		for (const [path, values] of Object.entries(stops) as [
			AnimationPath,
			Stops,
		][]) {
			for (const [fraction, value] of eased(values)) {
				// "Out" mirrors "in": the clip's resting value comes first, the hidden one last.
				const at = edge === "in" ? fraction : 1 - fraction;
				keyframes.push({
					...ref,
					propertyPath: path,
					time: mediaTimeFromSeconds({ seconds: start + at * length }),
					value: edge === "in" ? value : mirror(preset, value, values),
					interpolation: "linear",
				});
			}
		}
		applied++;
	}
	return { keyframes, replaced, skipped, applied };
}

export type CutTransitionId = "dip" | "push-left" | "push-right" | "zoom";
export const CUT_TRANSITIONS: {
	id: CutTransitionId;
	name: string;
	out: AnimationPresetId;
	in: AnimationPresetId;
}[] = [
	{ id: "dip", name: "Dip to black", out: "fade", in: "fade" },
	{ id: "push-left", name: "Push left", out: "slide-left", in: "slide-left" },
	{
		id: "push-right",
		name: "Push right",
		out: "slide-right",
		in: "slide-right",
	},
	{ id: "zoom", name: "Zoom through", out: "breathe", in: "zoom" },
];

/** The two clips at the cut before each selected clip, for the clips that have one. */
export function cutPairs({
	tracks,
	selected,
}: {
	tracks: SceneTracks;
	selected: ElementRef[];
}) {
	const frame = 1 / 30;
	const outgoing: ElementRef[] = [];
	const incoming: ElementRef[] = [];
	for (const ref of selected) {
		const track = findTrackInSceneTracks({ tracks, trackId: ref.trackId });
		const element = track?.elements.find((item) => item.id === ref.elementId);
		const start = element && mediaTimeToSeconds({ time: element.startTime });
		const previous =
			element && isVisualElement(element)
				? track?.elements.find(
						(item) =>
							item.id !== element.id &&
							isVisualElement(item) &&
							Math.abs(
								mediaTimeToSeconds({ time: item.startTime }) +
									mediaTimeToSeconds({ time: item.duration }) -
									(start ?? 0),
							) < frame,
					)
				: undefined;
		if (!track || !previous) continue;
		outgoing.push({ trackId: track.id, elementId: previous.id });
		incoming.push(ref);
	}
	return { outgoing, incoming };
}

/**
 * Transitions at the cut before each selected clip: the clip before it (on the same
 * track, ending where it starts) animates out and the clip animates in, each for half
 * the length. Clips play one after the other, so this is not an overlapping crossfade.
 */
export function buildCutTransitionKeyframes({
	tracks,
	selected,
	transition,
	seconds,
	canvas,
}: {
	tracks: SceneTracks;
	selected: ElementRef[];
	transition: CutTransitionId;
	seconds: number;
	canvas: { width: number; height: number };
}) {
	const definition = CUT_TRANSITIONS.find((item) => item.id === transition);
	if (!definition) throw new Error(`Unknown transition: ${transition}`);
	const { outgoing, incoming } = cutPairs({ tracks, selected });
	const half = seconds / 2;
	const out = buildAnimationPresetKeyframes({
		tracks,
		selected: outgoing,
		preset: definition.out,
		edge: "out",
		seconds: half,
		canvas,
	});
	const enter = buildAnimationPresetKeyframes({
		tracks,
		selected: incoming,
		preset: definition.in,
		edge: "in",
		seconds: half,
		canvas,
	});
	return {
		keyframes: [...out.keyframes, ...enter.keyframes],
		replaced: [...out.replaced, ...enter.replaced],
		applied: enter.applied,
		skipped:
			new Set(selected.map((ref) => `${ref.trackId}:${ref.elementId}`)).size -
			enter.applied,
	};
}

/** For slides, the exit continues the motion instead of reversing it. */
function mirror(preset: AnimationPresetId, value: number, values: Stops) {
	if (!preset.startsWith("slide-")) return value;
	const rest = values[values.length - 1][1];
	return rest - (value - rest);
}

/** The timeline span (seconds) to play so the creator sees what was just applied to the first chosen clip. */
export function previewWindow({
	tracks,
	refs,
	kind,
	seconds,
}: {
	tracks: SceneTracks;
	refs: ElementRef[];
	kind: AnimationEdge | "cut" | "motion";
	seconds: number;
}): { start: number; end: number } | null {
	const element = refs[0] && findElement(tracks, refs[0]);
	if (!element) return null;
	const start = mediaTimeToSeconds({ time: element.startTime });
	const clip = mediaTimeToSeconds({ time: element.duration });
	const length = Math.min(seconds, clip / 2);
	if (kind === "cut")
		return { start: start - seconds / 2, end: start + seconds / 2 };
	if (kind === "motion") return { start, end: start + Math.min(clip, seconds) };
	return kind === "in"
		? { start, end: start + length }
		: { start: start + clip - length, end: start + clip };
}

export type ClipMotionId = "breathe" | "zoom-out" | "pan-left" | "pan-right";
export const CLIP_MOTIONS: { id: ClipMotionId; name: string }[] = [
	{ id: "breathe", name: "Breathe" },
	{ id: "zoom-out", name: "Slow zoom out" },
	{ id: "pan-left", name: "Pan left" },
	{ id: "pan-right", name: "Pan right" },
];
const MOTION_PATHS: AnimationPath[] = [
	"transform.positionX",
	"transform.positionY",
	"transform.scaleX",
	"transform.scaleY",
];

/**
 * Slow motion across the whole clip (start to end, constant speed). It replaces the
 * clip's earlier scale and position keyframes, so it keeps fades but not zoom-type
 * In/Out animations; apply those afterwards and they continue from the motion.
 */
export function buildClipMotionKeyframes({
	tracks,
	selected,
	motion,
	canvas,
}: {
	tracks: SceneTracks;
	selected: ElementRef[];
	motion: ClipMotionId;
	canvas: { width: number; height: number };
}) {
	const keyframes: PresetKeyframe[] = [];
	const replaced: PresetKeyframeRef[] = [];
	let applied = 0;
	let skipped = 0;
	for (const ref of selected) {
		const element = findElement(tracks, ref);
		if (!element || !isVisualElement(element)) {
			skipped++;
			continue;
		}
		for (const keyframe of getElementKeyframes({
			animations: element.animations,
		}))
			if (
				MOTION_PATHS.includes(keyframe.propertyPath) ||
				keyframe.id.startsWith(LIBRARY_LOOP_PREFIX)
			)
				replaced.push({
					...ref,
					propertyPath: keyframe.propertyPath,
					keyframeId: keyframe.id,
				});
		const { scaleX, scaleY, position } = element.transform;
		const pan = Math.round(canvas.width * 0.05);
		const zoom = 1.1;
		const cover = 1.12;
		const values: Partial<Record<AnimationPath, [number, number]>> =
			motion === "breathe"
				? {
						"transform.scaleX": [scaleX, scaleX * zoom],
						"transform.scaleY": [scaleY, scaleY * zoom],
					}
				: motion === "zoom-out"
					? {
							"transform.scaleX": [scaleX * zoom, scaleX],
							"transform.scaleY": [scaleY * zoom, scaleY],
						}
					: {
							// Pans scale up a little so the moving image keeps covering the frame.
							"transform.positionX":
								motion === "pan-left"
									? [position.x + pan, position.x - pan]
									: [position.x - pan, position.x + pan],
							"transform.scaleX": [scaleX * cover, scaleX * cover],
							"transform.scaleY": [scaleY * cover, scaleY * cover],
						};
		for (const [path, [from, to]] of Object.entries(values) as [
			AnimationPath,
			[number, number],
		][])
			for (const [time, value] of [
				[0 as MediaTime, from],
				[element.duration, to],
			] as const)
				keyframes.push({
					...ref,
					propertyPath: path,
					time,
					value: Number(value.toFixed(4)),
					interpolation: "linear",
				});
		applied++;
	}
	return { keyframes, replaced, applied, skipped };
}

/** True when an In or Out animation sits on that edge. */
export function hasEdgeAnimation({
	element,
	edge,
}: {
	element: TimelineElement;
	edge: AnimationEdge;
}) {
	return (
		edgeKeyframes({ element, edge }).length > 0 || hasLibraryBlur(element, edge)
	);
}

/** True when the clip has a slow motion across it. */
export function hasClipMotion(element: TimelineElement) {
	return clipMotionKeyframes(element).length > 0;
}

/** Every cut where a visual clip starts as the one before it on the same track ends. */
export function cutStatus(tracks: SceneTracks) {
	const frame = 1 / 30;
	return pictureTracks(tracks).flatMap((track) => {
		const clips = track.elements
			.filter((element) => isVisualElement(element))
			.sort((a, b) => a.startTime - b.startTime);
		return clips.slice(1).flatMap((incoming, index) => {
			const outgoing = clips[index];
			const at = mediaTimeToSeconds({ time: incoming.startTime });
			const outgoingEnd =
				mediaTimeToSeconds({ time: outgoing.startTime }) +
				mediaTimeToSeconds({ time: outgoing.duration });
			if (Math.abs(outgoingEnd - at) >= frame) return [];
			return [
				{
					at,
					outgoing: { trackId: track.id, elementId: outgoing.id },
					incoming: { trackId: track.id, elementId: incoming.id },
					hasTransition:
						hasEdgeAnimation({ element: outgoing, edge: "out" }) &&
						hasEdgeAnimation({ element: incoming, edge: "in" }),
				},
			];
		});
	});
}

/** Scale and position keyframes of a slow clip motion, leaving In/Out animations out. */
export function clipMotionKeyframes(element: TimelineElement) {
	const edges = new Set(
		(["in", "out"] as const).flatMap((edge) =>
			edgeKeyframes({ element, edge }).map(
				(keyframe) => `${keyframe.propertyPath}:${keyframe.keyframeId}`,
			),
		),
	);
	return getElementKeyframes({ animations: element.animations })
		.filter(
			(keyframe) =>
				keyframe.id.startsWith(LIBRARY_LOOP_PREFIX) ||
				(MOTION_PATHS.includes(keyframe.propertyPath) &&
					!edges.has(`${keyframe.propertyPath}:${keyframe.id}`)),
		)
		.map((keyframe) => ({
			propertyPath: keyframe.propertyPath,
			keyframeId: keyframe.id,
		}));
}
