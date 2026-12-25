import { buildEffectParamPath } from "@/animation/effect-param-channel";
import { getElementKeyframes } from "@/animation/keyframe-query";
import { upsertPathKeyframe } from "@/animation/keyframes";
import {
	type AnimationEdge,
	clipMotionKeyframes,
	cutPairs,
	edgeKeyframes,
	hasLibraryBlur,
	LIBRARY_BLUR_PREFIX,
	LIBRARY_LOOP_PREFIX,
	restingValues,
	withoutKeyframes,
} from "@/animation/presets";
import { MIN_TRANSFORM_SCALE } from "@/animation/transform";
import type { AnimationPath } from "@/animation/types";
import { INTENSITY_TO_SIGMA_DIVISOR } from "@/effects/definitions/blur";
import type { Effect } from "@/effects/types";
import { FONT_SIZE_SCALE_REFERENCE } from "@/text/typography";
import { resolveAnimationTarget } from "@/timeline/animation-targets";
import { isVisualElement } from "@/timeline/element-utils";
import { findTrackInSceneTracks } from "@/timeline/track-element-update";
import type {
	ElementRef,
	SceneTracks,
	TimelineElement,
	VisualElement,
} from "@/timeline/types";
import { generateUUID } from "@/utils/id";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";
import { easedStops, type MotionValues } from "./motion-values";
import type { LibraryMotion, LibraryMove } from "./types";

const EDGE_STEPS = 8;
const LOOP_STEPS = 4;
/** A fast shake on a very long clip stops here instead of filling the project with keyframes. */
const MAX_LOOP_KEYFRAMES = 600;
const MAX_BLUR = 100;

export interface MotionUpdate extends ElementRef {
	patch: Partial<TimelineElement>;
}
interface Canvas {
	width: number;
	height: number;
}

const PATHS = {
	x: "transform.positionX",
	y: "transform.positionY",
	scaleX: "transform.scaleX",
	scaleY: "transform.scaleY",
	rotate: "transform.rotate",
	opacity: "opacity",
} as const;

/** One motion value on top of what the clip shows when it is at rest. */
function combine(
	property: keyof typeof PATHS,
	value: number,
	rest: ReturnType<typeof restingValues>,
	unit: Canvas,
) {
	switch (property) {
		case "x":
			return rest.x + value * unit.width;
		case "y":
			return rest.y + value * unit.height;
		case "scaleX":
		case "scaleY":
			return Math.max(MIN_TRANSFORM_SCALE, rest[property] * value);
		case "rotate":
			return rest.rotate + value;
		case "opacity":
			return rest.opacity * value;
	}
}

function withKeyframe(
	element: VisualElement,
	path: AnimationPath,
	seconds: number,
	value: number,
	keyframeId?: string,
): VisualElement {
	const target = resolveAnimationTarget({ element, path });
	if (!target) return element;
	return {
		...element,
		animations: upsertPathKeyframe({
			animations: element.animations,
			propertyPath: path,
			time: mediaTimeFromSeconds({ seconds }),
			value: Number(value.toFixed(4)),
			interpolation: "linear",
			keyframeId,
			kind: target.kind,
			defaultInterpolation: target.defaultInterpolation,
			coerceValue: target.coerceValue,
		}),
	} as VisualElement;
}

/** The clip without the blur an earlier OpenFilm motion left on that edge. */
function withoutBlur(
	element: VisualElement,
	edge: AnimationEdge,
): VisualElement {
	if (!hasLibraryBlur(element, edge)) return element;
	const isOurs = (id: string) => id.startsWith(LIBRARY_BLUR_PREFIX[edge]);
	const pathStart = `effects.${LIBRARY_BLUR_PREFIX[edge]}`;
	const { animations } = element;
	const gone = Object.entries(animations?.bindings ?? {}).filter(([path]) =>
		path.startsWith(pathStart),
	);
	const channels = new Set(
		gone.flatMap(
			([, binding]) =>
				binding?.components.map(({ channelId }) => channelId) ?? [],
		),
	);
	return {
		...element,
		effects: element.effects?.filter(({ id }) => !isOurs(id)),
		animations: animations && {
			bindings: Object.fromEntries(
				Object.entries(animations.bindings).filter(
					([path]) => !path.startsWith(pathStart),
				),
			),
			channels: Object.fromEntries(
				Object.entries(animations.channels).filter(([id]) => !channels.has(id)),
			),
		},
	} as VisualElement;
}

function withEdgeMotion(
	element: VisualElement,
	{
		edge,
		motion,
		seconds,
		unit,
	}: {
		edge: AnimationEdge;
		motion: MotionValues;
		seconds: number;
		unit: Canvas;
	},
): VisualElement {
	const clip = mediaTimeToSeconds({ time: element.duration });
	const length = Math.min(seconds, clip / 2);
	const start = edge === "in" ? 0 : clip - length;
	const join = edge === "in" ? length : start;
	const loops = getElementKeyframes({ animations: element.animations })
		.filter(({ id, time }) => {
			const at = mediaTimeToSeconds({ time });
			return (
				id.startsWith(LIBRARY_LOOP_PREFIX) &&
				(edge === "in" ? at <= join : at >= join)
			);
		})
		.map(({ id }) => ({ keyframeId: id }));
	const rest = restingValues({
		element,
		removed: edgeKeyframes({ element, edge }),
		seconds: join,
	});
	let next = withoutBlur(element, edge);
	next = {
		...next,
		animations: withoutKeyframes(next.animations, [
			...edgeKeyframes({ element, edge }),
			...loops,
		]),
	} as VisualElement;
	const { blur, ...moves } = motion.tracks;
	for (const [name, stops] of Object.entries(moves)) {
		const property = name as keyof typeof PATHS;
		for (const [at, value] of easedStops(stops, motion.ease, EDGE_STEPS))
			next = withKeyframe(
				next,
				PATHS[property],
				start + at * length,
				combine(property, value, rest, unit),
			);
	}
	if (blur) {
		const effect: Effect = {
			id: `${LIBRARY_BLUR_PREFIX[edge]}${generateUUID()}`,
			type: "blur",
			params: { intensity: 0 },
			enabled: true,
		};
		next = { ...next, effects: [...(next.effects ?? []), effect] };
		const path = buildEffectParamPath({
			effectId: effect.id,
			paramKey: "intensity",
		});
		for (const [at, value] of easedStops(blur, motion.ease, EDGE_STEPS))
			next = withKeyframe(
				next,
				path,
				start + at * length,
				Math.min(MAX_BLUR, value * INTENSITY_TO_SIGMA_DIVISOR),
			);
	}
	return next;
}

function withLoop(
	element: VisualElement,
	motion: MotionValues,
	unit: Canvas,
): VisualElement {
	const clip = mediaTimeToSeconds({ time: element.duration });
	const cleared = {
		...element,
		animations: withoutKeyframes(
			element.animations,
			clipMotionKeyframes(element),
		),
	} as VisualElement;
	// It runs between the clip's In and Out animations, so they keep their own shape.
	const times = (edge: AnimationEdge) => {
		const ids = new Set(
			edgeKeyframes({ element: cleared, edge }).map(
				({ keyframeId }) => keyframeId,
			),
		);
		return getElementKeyframes({ animations: cleared.animations })
			.filter(({ id }) => ids.has(id))
			.map(({ time }) => mediaTimeToSeconds({ time }));
	};
	const from = Math.max(0, ...times("in"));
	const to = Math.min(clip, ...times("out"));
	if (to - from <= 0) return cleared;
	const rest = restingValues({ element: cleared, removed: [], seconds: from });
	const cycles = Math.max(1, Math.round((to - from) / motion.seconds));
	const length = (to - from) / cycles;
	let next = cleared;
	for (const [name, stops] of Object.entries(motion.tracks)) {
		if (name === "blur") continue;
		const property = name as keyof typeof PATHS;
		const eased = easedStops(stops, motion.ease, LOOP_STEPS);
		const limit = Math.floor(MAX_LOOP_KEYFRAMES / eased.length);
		for (let cycle = 0; cycle < Math.min(cycles, limit); cycle++)
			for (const [at, value] of cycle ? eased.slice(1) : eased)
				next = withKeyframe(
					next,
					PATHS[property],
					from + (cycle + at) * length,
					combine(property, value, rest, unit),
					`${LIBRARY_LOOP_PREFIX}${generateUUID()}`,
				);
	}
	return next;
}

function updateEach(
	tracks: SceneTracks,
	refs: ElementRef[],
	change: (element: VisualElement) => VisualElement,
): MotionUpdate[] {
	const seen = new Set<string>();
	return refs.flatMap((ref) => {
		const element = findTrackInSceneTracks({
			tracks,
			trackId: ref.trackId,
		})?.elements.find((item) => item.id === ref.elementId);
		if (!element || !isVisualElement(element) || seen.has(element.id))
			return [];
		seen.add(element.id);
		const next = change(element);
		if (next === element) return [];
		return [
			{
				trackId: ref.trackId,
				elementId: ref.elementId,
				patch: { animations: next.animations, effects: next.effects },
			},
		];
	});
}

/** Puts one motion on the chosen clips. Text motions move by the size of the words. */
export function applyMotion({
	tracks,
	selected,
	item,
	seconds = item.motion.seconds,
	canvas,
}: {
	tracks: SceneTracks;
	selected: ElementRef[];
	item: LibraryMotion;
	/** How long an In or Out takes; a loop keeps its own beat. */
	seconds?: number;
	canvas: Canvas;
}): MotionUpdate[] {
	const { slot, motion } = item;
	return updateEach(tracks, selected, (element) => {
		if (item.kind === "text-motion" && element.type !== "text") return element;
		const letter =
			element.type === "text" && item.kind === "text-motion"
				? (element.fontSize * canvas.height) / FONT_SIZE_SCALE_REFERENCE
				: null;
		const unit = letter ? { width: letter, height: letter } : canvas;
		return slot === "loop"
			? withLoop(element, motion, unit)
			: withEdgeMotion(element, { edge: slot, motion, seconds, unit });
	});
}

/** One clip moves out and the next moves in, sharing the length, at each chosen clip's cut. */
export function applyMove({
	tracks,
	selected,
	item,
	seconds,
	canvas,
}: {
	tracks: SceneTracks;
	selected: ElementRef[];
	item: LibraryMove;
	seconds: number;
	canvas: Canvas;
}): { updates: MotionUpdate[]; incoming: ElementRef[] } {
	const { outgoing, incoming } = cutPairs({ tracks, selected });
	const key = (ref: ElementRef) => `${ref.trackId}:${ref.elementId}`;
	const leaving = new Set(outgoing.map(key));
	const entering = new Set(incoming.map(key));
	const updates = [...outgoing, ...incoming].flatMap((ref, index, all) => {
		if (all.findIndex((other) => key(other) === key(ref)) !== index) return [];
		// A clip between two cuts gets both its ends in one change.
		return updateEach(tracks, [ref], (element) => {
			const options = { seconds: seconds / 2, unit: canvas };
			let next = element;
			if (entering.has(key(ref)))
				next = withEdgeMotion(next, {
					edge: "in",
					motion: item.in,
					...options,
				});
			if (leaving.has(key(ref)))
				next = withEdgeMotion(next, {
					edge: "out",
					motion: item.out,
					...options,
				});
			return next;
		});
	});
	return { updates, incoming };
}

/** Takes away the blur OpenFilm motions added, before another animation replaces them. */
export function clearMotionBlur(
	tracks: SceneTracks,
	refs: ElementRef[],
	edge: AnimationEdge,
): MotionUpdate[] {
	return updateEach(tracks, refs, (element) => withoutBlur(element, edge));
}
