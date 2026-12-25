// Plan 32 · K1–K2: find a moment in a long recording from its Whisper phrases, and cut it
// at phrase boundaries. Whisper in the browser gives times per phrase, not per word.
import type { TranscriptionSegment } from "@/transcription/types";

export type Phrase = { i: number; start: number; end: number; text: string };

const round = (seconds: number) => Math.round(seconds * 100) / 100;

/** Clean Whisper segments into numbered phrases in time order. */
export function toPhrases(segments: TranscriptionSegment[]): Phrase[] {
	return segments
		.map((segment) => ({
			start: Math.max(0, segment.start),
			end: Math.max(segment.start, segment.end),
			text: segment.text.replace(/\s+/g, " ").trim(),
		}))
		.filter((phrase) => phrase.text && Number.isFinite(phrase.start))
		.sort((a, b) => a.start - b.start)
		.map((phrase, i) => ({
			i,
			start: round(phrase.start),
			end: round(phrase.end),
			text: phrase.text,
		}));
}

export const PHRASES_PER_PAGE = 200;

export function transcriptPage(phrases: Phrase[], offset: number) {
	const page = phrases.slice(offset, offset + PHRASES_PER_PAGE);
	return {
		phrases: page,
		total: phrases.length,
		nextOffset:
			offset + page.length < phrases.length ? offset + page.length : null,
	};
}

/** Breathing room kept around a cut, never reaching into the next phrase. */
const LEAD = 0.2;
const TAIL = 0.3;
/** Whisper's phrase boundary can sit a few hundredths into the next phrase's first sound. */
const CLEAR = 0.05;
export const MIN_CLIP_SECONDS = 1;

/**
 * Widen a requested range to whole phrases: it starts at the first phrase it touches and
 * ends at the last, so no phrase is cut in the middle.
 */
export function snapToPhrases(
	phrases: Phrase[],
	startSeconds: number,
	endSeconds: number,
	sourceSeconds: number,
) {
	if (!(endSeconds > startSeconds))
		throw new Error("The end must be after the start.");
	const inside = phrases.filter(
		(phrase) => phrase.end > startSeconds && phrase.start < endSeconds,
	);
	const first = inside[0];
	const last = inside.at(-1);
	if (!first || !last)
		throw new Error("No speech in that range. Read the transcript again.");
	const before = phrases[first.i - 1];
	const after = phrases[last.i + 1];
	// Whisper usually ends a phrase where the next begins, so the end stops a little short of
	// the next phrase. When phrases overlap, the phrase itself is kept whole.
	const floor = before ? Math.min(before.end, first.start) : 0;
	const ceiling = !after
		? sourceSeconds
		: after.start >= last.end
			? after.start - CLEAR
			: last.end;
	const start = round(Math.max(0, first.start - LEAD, floor));
	const end = round(Math.min(sourceSeconds, last.end + TAIL, ceiling));
	if (end - start < MIN_CLIP_SECONDS)
		throw new Error(`A clip needs at least ${MIN_CLIP_SECONDS} second.`);
	return {
		start,
		end,
		firstPhrase: first.i,
		lastPhrase: last.i,
		text: inside.map((phrase) => phrase.text).join(" "),
	};
}

/** Seconds cut from the source's start and end, and the clip's length. */
export function trimFor(start: number, end: number, sourceSeconds: number) {
	return {
		trimStart: start,
		duration: end - start,
		trimEnd: Math.max(0, sourceSeconds - end),
	};
}
