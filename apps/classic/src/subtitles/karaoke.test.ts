import { expect, test } from "bun:test";
import { highlightSegments } from "@/text/highlight";
import { estimatedWords, karaokeCues } from "./karaoke";

test("one cue per spoken word: same caption, that word highlighted, until the next word starts", () => {
	const cues = karaokeCues({
		text: "He rode east.",
		startTime: 10,
		duration: 2,
		words: [
			{ word: "He", start: 10.1, end: 10.3 },
			{ word: "rode", start: 10.4, end: 10.8 },
			{ word: "east.", start: 11, end: 11.6 },
		],
	});
	expect(
		cues.map(({ text, startTime, duration, highlight }) => [
			text,
			Number(startTime.toFixed(2)),
			Number(duration.toFixed(2)),
			highlight.start,
			highlight.end,
		]),
	).toEqual([
		["He rode east.", 10, 0.4, 0, 2],
		["He rode east.", 10.4, 0.6, 3, 7],
		["He rode east.", 11, 1, 8, 12],
	]);
});

test("the highlight leaves trailing punctuation unhighlighted", () => {
	const [cue] = karaokeCues({
		text: "Yes, now.",
		startTime: 0,
		duration: 1,
		words: [
			{ word: "Yes,", start: 0, end: 0.4 },
			{ word: "now.", start: 0.5, end: 0.9 },
		],
	});
	expect([cue.highlight.start, cue.highlight.end]).toEqual([0, 3]);
});

test("without word timings, a chunk's time is shared out by word length", () => {
	expect(
		estimatedWords({ text: "a bbb", startTime: 2, duration: 2 }).map((w) => [
			w.word,
			Number(w.start.toFixed(2)),
			Number(w.end.toFixed(2)),
		]),
	).toEqual([
		["a", 2, 2.5],
		["bbb", 2.5, 4],
	]);
});

test("a highlight is split across wrapped lines by character position", () => {
	expect(highlightSegments(["He rode", "east today."], 3, 12)).toEqual([
		{ line: 0, from: 3, to: 7 },
		{ line: 1, from: 0, to: 4 },
	]);
	expect(highlightSegments(["He rode", "east today."], 8, 12)).toEqual([
		{ line: 1, from: 0, to: 4 },
	]);
});
