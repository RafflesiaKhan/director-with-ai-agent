import type { WordTiming } from "@/production/contract";

export type Highlight = { start: number; end: number };
export type KaraokeCue = {
	text: string;
	startTime: number;
	duration: number;
	highlight: Highlight;
};

/** Each word of a caption with its character range (punctuation trimmed off the ends). */
function tokens(text: string) {
	return [...text.matchAll(/\S+/g)].map((match) => {
		const word = match[0];
		const lead = word.length - word.replace(/^[^\p{L}\p{N}]+/u, "").length;
		const core = word.replace(/[^\p{L}\p{N}]+$/u, "");
		const start = (match.index ?? 0) + lead;
		return {
			word,
			start,
			end: Math.max(start + 1, (match.index ?? 0) + core.length),
		};
	});
}

/** Word times shared out by length when a caption has no word timings (Whisper chunks). */
export function estimatedWords(caption: {
	text: string;
	startTime: number;
	duration: number;
}): WordTiming[] {
	const words = tokens(caption.text);
	const total = words.reduce((sum, item) => sum + item.word.length, 0) || 1;
	let at = caption.startTime;
	return words.map((item) => {
		const length = (item.word.length / total) * caption.duration;
		const timing = { word: item.word, start: at, end: at + length };
		at += length;
		return timing;
	});
}

/**
 * One cue per spoken word: the whole caption with that word highlighted, from the
 * word's start (the first covers the caption's lead-in) until the next word starts.
 */
export function karaokeCues(caption: {
	text: string;
	startTime: number;
	duration: number;
	words?: WordTiming[];
}): KaraokeCue[] {
	const ranges = tokens(caption.text);
	const words =
		caption.words?.length === ranges.length
			? caption.words
			: estimatedWords(caption);
	const end = caption.startTime + caption.duration;
	return ranges.map((range, index) => {
		const start = index === 0 ? caption.startTime : words[index].start;
		const next = index < ranges.length - 1 ? words[index + 1].start : end;
		return {
			text: caption.text,
			startTime: start,
			duration: Math.max(0.05, Math.min(next, end) - start),
			highlight: { start: range.start, end: range.end },
		};
	});
}
