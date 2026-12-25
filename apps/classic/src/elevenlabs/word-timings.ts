import { z } from "zod";
import type { WordTiming } from "@/production/contract";

export const elevenLabsAlignmentSchema = z.object({
	characters: z.array(z.string()),
	character_start_times_seconds: z.array(z.number()),
	character_end_times_seconds: z.array(z.number()),
});
export type ElevenLabsAlignment = z.infer<typeof elevenLabsAlignmentSchema>;

export const forcedAlignmentSchema = z.object({
	words: z.array(
		z.object({
			text: z.string(),
			start: z.number(),
			end: z.number(),
			loss: z.number().optional(),
		}),
	),
});

/** Forced alignment returns the script's words with the spaces between them as separate entries. */
export function forcedAlignmentToWords(
	alignment: z.infer<typeof forcedAlignmentSchema>,
): WordTiming[] {
	return alignment.words
		.map((item) => ({
			word: item.text.trim(),
			start: Math.max(0, item.start),
			end: Math.max(0, item.end),
		}))
		.filter((item) => item.word.length > 0);
}

/** Turns ElevenLabs' per-character timings into spoken words, leaving out [audio tags]. */
export function alignmentToWords(alignment: ElevenLabsAlignment): WordTiming[] {
	const {
		characters,
		character_start_times_seconds: starts,
		character_end_times_seconds: ends,
	} = alignment;
	if (starts.length !== characters.length || ends.length !== characters.length)
		throw new Error("The ElevenLabs alignment lists do not line up.");
	const words: WordTiming[] = [];
	let current: WordTiming | null = null;
	let inTag = false;
	const finish = () => {
		if (current) words.push(current);
		current = null;
	};
	characters.forEach((character, index) => {
		if (character === "[") {
			finish();
			inTag = true;
			return;
		}
		if (inTag) {
			if (character === "]") inTag = false;
			return;
		}
		if (/\s/.test(character)) {
			finish();
			return;
		}
		current = current
			? { ...current, word: current.word + character, end: ends[index] }
			: { word: character, start: starts[index], end: ends[index] };
	});
	finish();
	return words;
}
