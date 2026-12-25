import { z } from "zod";
import {
	PACING_PRESETS,
	type Pacing,
	pacingSchema,
} from "@/brand-guidelines/schema";
import { type EditStyle, editStyleSchema } from "./contract";
import { EDIT_STYLE_PRESETS } from "./edit-style";

/**
 * Learn a style from a reference video (plan 29 · E7). The server measures the video;
 * these pure functions turn the numbers and one frame judgement into style values.
 */

/** Frames per second of the small grey pass used for soft changes and motion. */
export const MOTION_FPS = 4;
/** Grey-level step (0–255) between frames a second apart that counts as a new picture. */
const SOFT_CHANGE = 12;
/** Grey-level step between neighbouring frames that counts as movement. */
const MOVING = 0.5;
const NEAR_CUT = 0.6;

export const captionLooks = ["none", "sentence", "karaoke", "slam"] as const;
export const judgedMotions = ["none", "slow-zoom", "pan", "loop"] as const;

/** What the vision model says about a contact sheet of the reference. */
export const judgementSchema = z
	.object({
		captions: z.enum(captionLooks),
		motion: z.enum(judgedMotions),
		shotMix: z
			.object({
				newImages: z.number().min(0).max(100),
				variants: z.number().min(0).max(100),
				crops: z.number().min(0).max(100),
				cards: z.number().min(0).max(100),
			})
			.strict(),
		look: z.string().max(300),
		notes: z.string().max(400),
	})
	.strict();
export type Judgement = z.infer<typeof judgementSchema>;

export type Mark = "measured" | "judged" | "guessed";

export type MeasuredNumbers = {
	/** Seconds of the reference that were measured, from its start. */
	seconds: number;
	hardCuts: number;
	softChanges: number;
	/** Picture changes (hard cuts, plus soft ones when soft changes lead) per 10 s. */
	changesPer10s: number;
	shotMedian: number;
	shotP25: number;
	shotP75: number;
	shotP90: number;
	/** Share of frames between cuts where the picture moves. */
	movingShare: number;
};

const near = (t: number, cuts: number[]) =>
	cuts.some((cut) => Math.abs(t - cut) < NEAR_CUT);

function quantile(sorted: number[], q: number) {
	if (!sorted.length) return 0;
	const at = (sorted.length - 1) * q;
	const low = Math.floor(at);
	return sorted[low] + (sorted[Math.ceil(at)] - sorted[low]) * (at - low);
}
const round = (value: number, step = 0.1) =>
	Number((Math.round(value / step) * step).toFixed(2));

/**
 * Numbers from the hard cuts (`hyperframes measure cuts`) and the grey frames' differences.
 * `steps[i]` is the mean difference between frame i and i+1; `seconds1[i]` between frame i
 * and the frame one second later, which catches dissolves that never make a hard cut.
 */
export function measureReference(input: {
	seconds: number;
	hardCuts: number[];
	steps: number[];
	seconds1: number[];
}): MeasuredNumbers {
	const { seconds, hardCuts } = input;
	const soft: number[] = [];
	input.seconds1.forEach((diff, index) => {
		const t = index / MOTION_FPS;
		if (diff > SOFT_CHANGE && !near(t + 0.5, hardCuts)) {
			if (!soft.length || t - (soft.at(-1) ?? 0) > 2) soft.push(t);
		}
	});
	const softLeads = soft.length > hardCuts.length;
	const changes = (softLeads ? [...hardCuts, ...soft] : hardCuts)
		.filter((t) => t > 0.3 && t < seconds - 0.3)
		.sort((a, b) => a - b);
	const edges = [0, ...changes, seconds];
	const shots = edges
		.slice(1)
		.map((end, index) => end - edges[index])
		.filter((length) => length > 0.05)
		.sort((a, b) => a - b);
	const inside = input.steps.filter(
		(_, index) => !near(index / MOTION_FPS, hardCuts),
	);
	return {
		seconds,
		hardCuts: hardCuts.length,
		softChanges: soft.length,
		changesPer10s: round((changes.length / seconds) * 10, 0.01),
		shotMedian: round(quantile(shots, 0.5), 0.01),
		shotP25: round(quantile(shots, 0.25), 0.01),
		shotP75: round(quantile(shots, 0.75), 0.01),
		shotP90: round(quantile(shots, 0.9), 0.01),
		movingShare: inside.length
			? round(
					inside.filter((step) => step > MOVING).length / inside.length,
					0.01,
				)
			: 0,
	};
}

export type LearnedStyle = {
	pacing: Pacing;
	editing: EditStyle;
	marks: Record<string, Mark>;
	/** The starter the guessed values come from. */
	nearest: {
		pacing: keyof typeof PACING_PRESETS;
		editing: keyof typeof EDIT_STYLE_PRESETS;
	};
};

function normalisedMix(mix: Judgement["shotMix"]): Pacing["shotMix"] {
	const keys = ["newImages", "variants", "crops", "cards"] as const;
	const total = keys.reduce((sum, key) => sum + mix[key], 0) || 1;
	const out = Object.fromEntries(
		keys.map((key) => [key, Math.round((mix[key] / total) * 100)]),
	) as Pacing["shotMix"];
	const biggest = keys.reduce((a, b) => (out[a] >= out[b] ? a : b));
	out[biggest] += 100 - keys.reduce((sum, key) => sum + out[key], 0);
	return out;
}

/** Style values from the numbers and, when there is one, the frame judgement. */
export function learnStyle(
	numbers: MeasuredNumbers,
	judgement: Judgement | null,
): LearnedStyle {
	const median = numbers.shotMedian;
	const nearest = {
		pacing:
			median <= 2.5
				? ("fast-cut" as const)
				: median <= 10
					? ("captioned-explainer" as const)
					: ("calm-storybook" as const),
		editing:
			median <= 2.5
				? ("fast-short" as const)
				: median <= 10
					? ("story-short" as const)
					: ("calm-short" as const),
	};
	const starterPacing = PACING_PRESETS[nearest.pacing].pacing;
	const starterEditing = EDIT_STYLE_PRESETS[nearest.editing].values;
	const marks: Record<string, Mark> = {};
	const cut = numbers.softChanges > numbers.hardCuts ? "soft" : "hard";
	marks["pacing.cut"] = "measured";
	marks["pacing.shotSeconds"] = "measured";
	const min = Math.min(120, Math.max(0.5, round(numbers.shotP25)));
	const shotSeconds = {
		min,
		max: Math.min(120, Math.max(min, round(numbers.shotP75))),
	};

	let shotMotion: Pacing["shotMotion"];
	if (numbers.movingShare < 0.08) shotMotion = "none";
	else if (numbers.movingShare > 0.3) shotMotion = "loop";
	else
		shotMotion =
			judgement &&
			(judgement.motion === "slow-zoom" || judgement.motion === "pan")
				? judgement.motion
				: "slow-zoom";
	marks["pacing.shotMotion"] =
		numbers.movingShare >= 0.08 &&
		numbers.movingShare <= 0.3 &&
		judgement &&
		(judgement.motion === "slow-zoom" || judgement.motion === "pan")
			? "judged"
			: "measured";

	const looks = judgement?.captions ?? null;
	const captionMark: Mark = looks ? "judged" : "guessed";
	const pacingCaptions: Pacing["captions"] = looks
		? looks === "slam"
			? "none"
			: looks
		: starterPacing.captions;
	const editingCaptions: EditStyle["captions"] =
		looks ?? starterEditing.captions;
	marks["pacing.captions"] = captionMark;
	marks["editing.captions"] = captionMark;
	marks["pacing.shotMix"] = judgement ? "judged" : "guessed";

	const pacing = pacingSchema.parse({
		preset: "custom",
		shotSeconds,
		shotMix: judgement
			? normalisedMix(judgement.shotMix)
			: starterPacing.shotMix,
		shotMotion,
		cut,
		captions: pacingCaptions,
	});

	const still = shotMotion === "none";
	marks["editing.sceneTransition"] = "measured";
	marks["editing.stillLimitSeconds"] = still ? "measured" : "guessed";
	for (const key of [
		"editing.emphasisPer10s",
		"editing.soundsPer10s",
		"editing.soundGainDb",
		"editing.musicGainDb",
		"editing.kinds",
	])
		marks[key] = "guessed";
	const kinds = starterEditing.kinds.filter((kind) => kind !== "captions");
	const editing = editStyleSchema.parse({
		...starterEditing,
		preset: "custom",
		captions: editingCaptions,
		kinds: editingCaptions === "none" ? kinds : ["captions", ...kinds],
		sceneTransition: cut === "soft" ? "dip" : "hard",
		stillLimitSeconds: still
			? Math.min(60, Math.max(0.5, Math.ceil(numbers.shotP90 * 2) / 2))
			: starterEditing.stillLimitSeconds,
	});
	return { pacing, editing, marks, nearest };
}
