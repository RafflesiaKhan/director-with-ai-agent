import type { Pacing } from "@/brand-guidelines/schema";
import type { Production, Shot, StoryScene, WordTiming } from "./contract";
import { narrationText } from "./draft";

export type ShotInput = {
	kind: Shot["kind"];
	/** The exact narration words this shot covers. */
	text: string;
	visual: string;
	/** 1-based position of an earlier shot in the same list (variants and crops). */
	sourceShot: number | null;
	cardText: string | null;
};

const normal = (word: string) =>
	word.toLowerCase().replace(/[^\p{L}\p{N}'’]/gu, "");
const words = (text: string) => text.trim().split(/\s+/).filter(Boolean);

/**
 * Turns the Director's shots (given as text) into word spans of the scene's
 * narration. The shots, read in order, must be exactly the narration's words.
 */
export function buildShotList(narration: string, inputs: ShotInput[]): Shot[] {
	const script = words(narration);
	let next = 0;
	const shots: Shot[] = inputs.map((input, index) => {
		const number = index + 1;
		const shotWords = words(input.text);
		if (shotWords.length === 0) throw new Error(`Shot ${number} has no words.`);
		shotWords.forEach((word, offset) => {
			const expected = script[next + offset];
			if (expected === undefined)
				throw new Error(
					`Shot ${number} goes past the end of the narration at "${word}". The narration ends with "${script.slice(-6).join(" ")}". Every shot, including cards and variants, is shown while narration words are spoken, so it must use the next narration words; never add words.`,
				);
			if (normal(expected) !== normal(word))
				throw new Error(
					`Shot ${number} should continue with "${expected}" but has "${word}". Shots must follow the narration word for word.`,
				);
		});
		const shot: Shot = {
			id: `shot-${number}`,
			kind: input.kind,
			firstWord: next,
			lastWord: next + shotWords.length - 1,
			text: input.text.trim(),
			visual: input.visual.trim(),
		};
		next += shotWords.length;
		if (input.kind === "variant" || input.kind === "crop") {
			const source = input.sourceShot;
			if (!source || source >= number)
				throw new Error(`Shot ${number} needs an earlier shot to start from.`);
			if (inputs[source - 1].kind === "card")
				throw new Error(
					`Shot ${number} must start from an earlier picture (a new image or variant), not a card.`,
				);
			shot.sourceShotId = `shot-${source}`;
		}
		if (input.kind === "card") {
			if (!input.cardText?.trim())
				throw new Error(`Shot ${number} is a card and needs card text.`);
			shot.cardText = input.cardText.trim();
		}
		return shot;
	});
	if (next < script.length)
		throw new Error(
			`The shot list does not reach the end of the narration (it stops before "${script[next]}").`,
		);
	return shots;
}

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Seconds on screen for each shot: from its first word to the next shot's first
 * word (the last shot ends on its last word). Without word timings, the scene's
 * estimate is shared out by word count.
 */
export function shotDurations(
	shots: Shot[],
	{
		estimatedSeconds,
		wordCount,
		words: timings,
	}: { estimatedSeconds: number; wordCount: number; words?: WordTiming[] },
): number[] {
	if (timings && timings.length === wordCount)
		return shots.map((shot, index) => {
			const start = timings[shot.firstWord].start;
			const end =
				index < shots.length - 1
					? timings[shots[index + 1].firstWord].start
					: timings[shot.lastWord].end;
			return round(end - start);
		});
	return shots.map((shot) =>
		round(
			((shot.lastWord - shot.firstWord + 1) / wordCount) * estimatedSeconds,
		),
	);
}

/** Shots whose time on screen is outside the style's shot length. */
export type PaceProblem = {
	shot: number;
	seconds: number;
	problem: "too long" | "too short";
};

export function shotPaceReport(
	seconds: number[],
	pacing: Pacing | undefined,
): PaceProblem[] {
	if (!pacing) return [];
	return seconds.flatMap((value, index): PaceProblem[] =>
		value > pacing.shotSeconds.max
			? [{ shot: index + 1, seconds: value, problem: "too long" }]
			: value < pacing.shotSeconds.min
				? [{ shot: index + 1, seconds: value, problem: "too short" }]
				: [],
	);
}

export function withScene(
	production: Production,
	version: number,
	sceneId: string,
	change: (scene: StoryScene, narration: string) => StoryScene,
): Production {
	const draft = production.drafts.find((item) => item.version === version);
	if (!draft || production.activeVersion !== version)
		throw new Error("Read the current draft version before changing shots.");
	const scene = draft.scenes.find((item) => item.id === sceneId);
	if (!scene) throw new Error("The scene is not in this draft.");
	const next = change(scene, narrationText(draft, scene.narrationSegmentIds));
	return {
		...production,
		drafts: production.drafts.map((item) =>
			item.version === version
				? {
						...item,
						scenes: item.scenes.map((each) =>
							each.id === sceneId ? next : each,
						),
					}
				: item,
		),
	};
}

/** Saves the Director's shot list; the creator must approve it again. */
export function saveShotList(
	production: Production,
	version: number,
	sceneId: string,
	inputs: ShotInput[],
) {
	return withScene(production, version, sceneId, (scene, narration) => ({
		...scene,
		shots: buildShotList(narration, inputs),
		shotsApproved: false,
	}));
}

/** The creator's edit to one shot's description or card text; approval is cleared. */
export function editShot(
	production: Production,
	version: number,
	sceneId: string,
	shotId: string,
	patch: { visual?: string; cardText?: string },
) {
	return withScene(production, version, sceneId, (scene) => {
		const shot = scene.shots?.find((item) => item.id === shotId);
		if (!shot) throw new Error(`This scene has no ${shotId}.`);
		if (patch.cardText !== undefined && shot.kind !== "card")
			throw new Error(`${shotId} is not a card.`);
		return {
			...scene,
			shots: scene.shots?.map((item) =>
				item.id === shotId ? { ...item, ...patch } : item,
			),
			shotsApproved: false,
		};
	});
}

export function approveShotList(
	production: Production,
	version: number,
	sceneId: string,
) {
	return withScene(production, version, sceneId, (scene) => {
		if (!scene.shots?.length)
			throw new Error("This scene has no shot list yet.");
		return { ...scene, shotsApproved: true };
	});
}
