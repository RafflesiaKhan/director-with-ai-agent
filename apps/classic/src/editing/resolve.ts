import type { CutTransitionId } from "@/animation/presets";
import type { MusicItem } from "@/music/types";
import type { WordTiming } from "@/production/contract";
import { karaokeCues } from "@/subtitles/karaoke";
import {
	KARAOKE_STYLE,
	SENTENCE_BOX_STYLE,
	sentenceCaptions,
} from "@/subtitles/sentence-captions";
import type { SubtitleStyleOverrides } from "@/subtitles/types";
import type { Edit, EditPlan, OverlayBlock } from "./contract";
import {
	type EditDefaults,
	EMPHASIS_STYLE,
	HOOK_STYLE,
	SAFE_ZONE,
	SLAM_STYLE,
	TEXT_OUTLINE,
} from "./defaults";

export type ClipSpan = {
	trackId: string;
	elementId: string;
	start: number;
	end: number;
};

export type EditScene = {
	id: string;
	name: string;
	/** Absent when the scene is not on the timeline. */
	clip?: ClipSpan;
	/** Voice clip start minus its trim start; absent when the voiceover is not placed. */
	audioStart?: number;
	words?: WordTiming[];
	shots: (ClipSpan & { shotId: string })[];
};

export type EditContext = {
	scenes: EditScene[];
	baseScale: (clip: ClipSpan, localSeconds: number) => number;
	/** Whether a clip is a still the creator has not scaled; absent, nothing pushes in. */
	canPush?: (clip: ClipSpan) => boolean;
	soundSeconds: (soundId: string) => number | undefined;
};

export type ResolvedText = {
	editId: string;
	role: "caption" | "hook" | "emphasis";
	text: string;
	start: number;
	duration: number;
	style: SubtitleStyleOverrides;
	highlight?: { start: number; end: number };
	outline?: { color: string; widthRatio: number };
	popIn: boolean;
};

export type ResolvedKeyframe = {
	editId: string;
	trackId: string;
	elementId: string;
	propertyPath: "transform.scaleX" | "transform.scaleY";
	localSeconds: number;
	value: number;
};

export type ResolvedTransition = {
	editId: string;
	trackId: string;
	elementId: string;
	transition: CutTransitionId;
};

export type ResolvedSound = {
	editId: string;
	soundId: string;
	start: number;
	gainDb: number;
};

export type ResolvedMusic = {
	editId: string;
	item: MusicItem;
	start: number;
	duration: number;
	gainDb: number;
};

/** A card or callout, rendered from a HyperFrames block as a transparent clip. */
export type ResolvedOverlay = {
	editId: string;
	kind: "card" | "callout";
	block: OverlayBlock;
	text: string;
	start: number;
	duration: number;
};

export type EditStatus = { editId: string; ok: boolean; reason?: string };

export type ResolvedEdits = {
	texts: ResolvedText[];
	keyframes: ResolvedKeyframe[];
	transitions: ResolvedTransition[];
	sounds: ResolvedSound[];
	music: ResolvedMusic[];
	overlays: ResolvedOverlay[];
	statuses: EditStatus[];
	warnings: string[];
};

/** Raised inside a rule to fail one edit with its reason. */
class EditFailure extends Error {}

const PUNCH_UP_SECONDS = 0.08;
const PUNCH_DOWN_SECONDS = 0.35;
const SLAM_LAST_WORD_TAIL = 0.2;
/** The edit id the automatic push-in keyframes are recorded under. */
export const PUSH_IN_ID = "~push-in";
/** Upper-case letters that fit across the frame at SLAM_STYLE's size; longer words shrink. */
const SLAM_FIT_LETTERS = 8;

/** A slam word's style, smaller when the word would run past the sides. */
export function slamStyle(word: string): SubtitleStyleOverrides {
	if (word.length <= SLAM_FIT_LETTERS) return SLAM_STYLE;
	return {
		...SLAM_STYLE,
		fontSize: ((SLAM_STYLE.fontSize ?? 8) * SLAM_FIT_LETTERS) / word.length,
	};
}

/** The scale pop and fade a text pops in with; `seconds` is its pop length. */
export function popInKeyframes(seconds: number) {
	const scale = [
		{ at: 0, value: 0.7 },
		{ at: 0.6 * seconds, value: 1.08 },
		{ at: seconds, value: 1 },
	];
	return [
		...scale.map((key) => ({ path: "transform.scaleX" as const, ...key })),
		...scale.map((key) => ({ path: "transform.scaleY" as const, ...key })),
		{ path: "opacity" as const, at: 0, value: 0 },
		{ path: "opacity" as const, at: 0.4 * seconds, value: 1 },
	];
}

/** Keeps a caption style out of the bottom and side safe zones. */
const insideSafeZone = (
	style: SubtitleStyleOverrides,
): SubtitleStyleOverrides => ({
	...style,
	placement: {
		...style.placement,
		verticalAlign: "bottom",
		marginVerticalRatio: SAFE_ZONE.bottom + 0.02,
		marginLeftRatio: Math.max(
			style.placement?.marginLeftRatio ?? 0,
			SAFE_ZONE.side,
		),
		marginRightRatio: Math.max(
			style.placement?.marginRightRatio ?? 0,
			SAFE_ZONE.side,
		),
	},
});

/** A word without the punctuation around it, falling back to the word itself. */
const bareWord = (word: string) =>
	word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") || word;

/** Resolves every enabled edit to exact timeline times; a failing edit is reported, not applied. */
export function resolveEditPlan({
	context,
	plan,
	defaults,
}: {
	context: EditContext;
	plan: EditPlan;
	defaults: EditDefaults;
}): ResolvedEdits {
	const out: ResolvedEdits = {
		texts: [],
		keyframes: [],
		transitions: [],
		sounds: [],
		music: [],
		overlays: [],
		statuses: [],
		warnings: [],
	};

	const findScene = (id: string | undefined) => {
		const scene = context.scenes.find((item) => item.id === id);
		if (!scene) throw new EditFailure(`Scene “${id}” is not in this draft.`);
		if (!scene.clip)
			throw new EditFailure(`Scene “${scene.name}” is not on the timeline.`);
		return { ...scene, clip: scene.clip };
	};
	const timedWords = (scene: EditScene) => {
		if (!scene.words?.length || scene.audioStart === undefined)
			throw new EditFailure(`Get word timings first for “${scene.name}”.`);
		return { words: scene.words, audioStart: scene.audioStart };
	};
	const wordAt = (scene: EditScene, index: number) => {
		const { words, audioStart } = timedWords(scene);
		const word = words[index];
		if (!word)
			throw new EditFailure(
				`Word ${index} is past the end of “${scene.name}” (${words.length} words).`,
			);
		return { word, start: audioStart + word.start, end: audioStart + word.end };
	};
	const outsidePicture = (scene: EditScene, index: number) =>
		new EditFailure(`Word ${index} is outside “${scene.name}”'s picture.`);
	/** The clip a cut sits in front of: the named shot, else the scene clip. */
	const cutClip = (
		scene: EditScene & { clip: ClipSpan },
		cutBefore: string | undefined,
	): ClipSpan => {
		if (cutBefore === undefined) return scene.clip;
		const shot = scene.shots.find((item) => item.shotId === cutBefore);
		if (!shot)
			throw new EditFailure(`Shot “${cutBefore}” is not on the timeline.`);
		return shot;
	};

	const spanKey = (clip: ClipSpan) => `${clip.trackId}|${clip.elementId}`;
	/** Clips a soft transition animates, in and out; a push-in would fight its keyframes. */
	const transitioned = new Set<string>();
	const spans = context.scenes.flatMap((scene) => [
		...(scene.clip ? [scene.clip] : []),
		...scene.shots,
	]);
	for (const item of plan.edits) {
		if (!item.enabled || item.kind !== "transition") continue;
		if (item.transition === undefined || item.transition === "hard") continue;
		try {
			const incoming = cutClip(findScene(item.sceneId), item.cutBefore);
			transitioned.add(spanKey(incoming));
			for (const span of spans)
				if (
					span.trackId === incoming.trackId &&
					Math.abs(span.end - incoming.start) < 1 / 30
				)
					transitioned.add(spanKey(span));
		} catch (cause) {
			if (!(cause instanceof EditFailure)) throw cause;
		}
	}
	/** Every still shot, or the scene clip when a scene has none, pushes in slowly (E4). */
	const pushed = new Map<string, ClipSpan>();
	if (context.canPush && defaults.pushInScale > 1)
		for (const scene of context.scenes)
			for (const clip of scene.shots.length
				? scene.shots
				: scene.clip
					? [scene.clip]
					: [])
				if (!transitioned.has(spanKey(clip)) && context.canPush(clip))
					pushed.set(spanKey(clip), clip);
	const pushAt = (clip: ClipSpan, local: number) =>
		pushed.has(spanKey(clip))
			? 1 + ((defaults.pushInScale - 1) * local) / (clip.end - clip.start)
			: 1;

	const resolveOne = (item: Edit) => {
		if (item.kind === "captions") {
			resolveCaptions(item);
			return;
		}
		if (item.kind === "music") {
			resolveMusic(item);
			return;
		}
		const scene = findScene(item.sceneId);
		const index = item.wordIndex ?? 0;
		switch (item.kind) {
			case "hook": {
				const duration =
					item.lastWord === undefined
						? defaults.hookSeconds
						: wordAt(scene, item.lastWord).end - scene.clip.start;
				if (duration <= 0 && item.lastWord !== undefined)
					throw outsidePicture(scene, item.lastWord);
				out.texts.push({
					editId: item.id,
					role: "hook",
					text: item.text ?? "",
					start: scene.clip.start,
					duration,
					style: HOOK_STYLE,
					popIn: true,
				});
				return;
			}
			case "emphasis": {
				const word = wordAt(scene, index);
				out.texts.push({
					editId: item.id,
					role: "emphasis",
					text: item.text ?? bareWord(word.word.word),
					start: word.start,
					duration: Math.max(0.4, word.end - word.start + 0.15),
					style: EMPHASIS_STYLE,
					outline: TEXT_OUTLINE,
					popIn: true,
				});
				return;
			}
			case "zoom-punch": {
				const time = wordAt(scene, index).start;
				const clip =
					scene.shots.find((shot) => shot.start <= time && time < shot.end) ??
					scene.clip;
				if (time < clip.start || time >= clip.end)
					throw outsidePicture(scene, index);
				const length = clip.end - clip.start;
				const at = time - clip.start;
				const steps = [
					{ local: at, factor: 1 },
					{
						local: Math.min(at + PUNCH_UP_SECONDS, length),
						factor: defaults.punchScale,
					},
					{ local: Math.min(at + PUNCH_DOWN_SECONDS, length), factor: 1 },
				];
				for (const propertyPath of [
					"transform.scaleX",
					"transform.scaleY",
				] as const) {
					for (const step of steps) {
						out.keyframes.push({
							editId: item.id,
							trackId: clip.trackId,
							elementId: clip.elementId,
							propertyPath,
							localSeconds: step.local,
							value:
								context.baseScale(clip, step.local) *
								pushAt(clip, step.local) *
								step.factor,
						});
					}
				}
				return;
			}
			case "transition": {
				const clip = cutClip(scene, item.cutBefore);
				if (item.transition === "hard" || item.transition === undefined) return;
				out.transitions.push({
					editId: item.id,
					trackId: clip.trackId,
					elementId: clip.elementId,
					transition: item.transition,
				});
				return;
			}
			case "card":
			case "callout": {
				const start =
					item.wordIndex === undefined
						? scene.clip.start
						: wordAt(scene, item.wordIndex).start;
				if (start < scene.clip.start || start >= scene.clip.end)
					throw outsidePicture(scene, index);
				const end = Math.min(
					item.lastWord === undefined
						? start + defaults.overlaySeconds
						: wordAt(scene, item.lastWord).end,
					scene.clip.end,
				);
				if (end <= start)
					throw new EditFailure(
						`Word ${item.lastWord} comes before the ${item.kind}'s start.`,
					);
				out.overlays.push({
					editId: item.id,
					kind: item.kind,
					block:
						item.block ?? (item.kind === "card" ? "hw-title" : "hw-text-cloud"),
					text: item.text ?? "",
					start,
					// Hundredths, as the overlay renders and is cached.
					duration: Math.round((end - start) * 100) / 100,
				});
				return;
			}
			case "sound": {
				const length = context.soundSeconds(item.sound ?? "");
				if (length === undefined)
					throw new EditFailure(`Unknown sound “${item.sound}”.`);
				const at =
					item.wordIndex === undefined
						? cutClip(scene, item.cutBefore).start
						: wordAt(scene, item.wordIndex).start;
				out.sounds.push({
					editId: item.id,
					soundId: item.sound ?? "",
					start: Math.max(0, item.lead ? at - length : at),
					gainDb: defaults.soundGainDb,
				});
			}
		}
	};

	/** The bed runs from the first placed scene's start to the last one's end. */
	const resolveMusic = (item: Edit) => {
		const clips = context.scenes.flatMap((scene) =>
			scene.clip ? [scene.clip] : [],
		);
		if (!item.music || clips.length === 0)
			throw new EditFailure("No scene is on the timeline.");
		const start = Math.min(...clips.map((clip) => clip.start));
		out.music.push({
			editId: item.id,
			item: item.music,
			start,
			duration: Math.max(...clips.map((clip) => clip.end)) - start,
			gainDb: defaults.musicGainDb,
		});
	};

	const resolveCaptions = (item: Edit) => {
		const timed = context.scenes.filter(
			(scene) =>
				scene.clip && scene.words?.length && scene.audioStart !== undefined,
		);
		if (timed.length === 0)
			throw new EditFailure("Get word timings first for at least one scene.");
		if (item.treatment === "slam") {
			for (const scene of timed) {
				const { words, audioStart } = timedWords(scene);
				words.forEach((word, index) => {
					const start = audioStart + word.start;
					const end = words[index + 1]
						? audioStart + words[index + 1].start
						: audioStart + word.end + SLAM_LAST_WORD_TAIL;
					const text = bareWord(word.word).toUpperCase();
					out.texts.push({
						editId: item.id,
						role: "caption",
						text,
						start,
						duration: end - start,
						style: slamStyle(text),
						outline: TEXT_OUTLINE,
						popIn: true,
					});
				});
			}
			return;
		}
		const captions = sentenceCaptions({
			scenes: timed.map((scene) => ({
				startSeconds: scene.audioStart ?? 0,
				words: scene.words ?? [],
			})),
		});
		if (item.treatment === "karaoke") {
			for (const cue of captions.flatMap((caption) => karaokeCues(caption))) {
				out.texts.push({
					editId: item.id,
					role: "caption",
					text: cue.text,
					start: cue.startTime,
					duration: cue.duration,
					style: insideSafeZone(KARAOKE_STYLE),
					highlight: cue.highlight,
					popIn: false,
				});
			}
			return;
		}
		for (const cue of captions) {
			out.texts.push({
				editId: item.id,
				role: "caption",
				text: cue.text,
				start: cue.startTime,
				duration: cue.duration,
				style: insideSafeZone(cue.style ?? SENTENCE_BOX_STYLE),
				popIn: false,
			});
		}
	};

	for (const item of plan.edits) {
		if (!item.enabled) continue;
		const before = {
			texts: out.texts.length,
			keyframes: out.keyframes.length,
			transitions: out.transitions.length,
			sounds: out.sounds.length,
			music: out.music.length,
			overlays: out.overlays.length,
		};
		try {
			resolveOne(item);
			out.statuses.push({ editId: item.id, ok: true });
		} catch (cause) {
			if (!(cause instanceof EditFailure)) throw cause;
			// A failed edit leaves nothing behind.
			out.texts.length = before.texts;
			out.keyframes.length = before.keyframes;
			out.transitions.length = before.transitions;
			out.sounds.length = before.sounds;
			out.music.length = before.music;
			out.overlays.length = before.overlays;
			out.statuses.push({ editId: item.id, ok: false, reason: cause.message });
		}
	}
	for (const clip of pushed.values())
		for (const propertyPath of [
			"transform.scaleX",
			"transform.scaleY",
		] as const)
			for (const local of [0, clip.end - clip.start])
				out.keyframes.push({
					editId: PUSH_IN_ID,
					trackId: clip.trackId,
					elementId: clip.elementId,
					propertyPath,
					localSeconds: local,
					value: context.baseScale(clip, local) * pushAt(clip, local),
				});
	return out;
}
