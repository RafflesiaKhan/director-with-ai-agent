import { expect, test } from "bun:test";
import { sentenceCaptions } from "./sentence-captions";

/** Words spoken one after another, each 0.4 s long with 0.1 s between them. */
function spoken(text: string, start = 0) {
	return text.split(" ").map((word, index) => ({
		word,
		start: start + index * 0.5,
		end: start + index * 0.5 + 0.4,
	}));
}

const plain = (cues: ReturnType<typeof sentenceCaptions>) =>
	cues.map(({ text, startTime, duration }) => [
		text,
		Number(startTime.toFixed(2)),
		Number(duration.toFixed(2)),
	]);

test("one caption per sentence, timed from its first word to the next caption", () => {
	expect(
		plain(
			sentenceCaptions({
				scenes: [
					{ startSeconds: 10, words: spoken("He rode east. Then he stopped!") },
				],
			}),
		),
	).toEqual([
		["He rode east.", 10, 1.5],
		["Then he stopped!", 11.5, 1.4],
	]);
});

test("long sentences split at a comma, or after the word limit", () => {
	const cues = sentenceCaptions({
		scenes: [
			{
				startSeconds: 0,
				words: spoken(
					"At twenty, Alexander inherited a kingdom and an army that was ready to march across the known world",
				),
			},
		],
		maxWords: 8,
	});
	expect(cues.map((cue) => cue.text)).toEqual([
		"At twenty,",
		"Alexander inherited a kingdom and an army that",
		"was ready to march across the known world",
	]);
});

test("a long pause ends the caption with the last word, and captions never overlap", () => {
	const words = [...spoken("First line."), ...spoken("Second line.", 5)];
	const cues = sentenceCaptions({ scenes: [{ startSeconds: 0, words }] });
	expect(plain(cues)).toEqual([
		["First line.", 0, 0.9],
		["Second line.", 5, 0.9],
	]);
});

test("scenes keep their own timeline start and very short captions are held long enough to read", () => {
	const cues = sentenceCaptions({
		scenes: [
			{ startSeconds: 0, words: [{ word: "Yes.", start: 0.1, end: 0.3 }] },
			{ startSeconds: 20, words: spoken("Next scene.") },
		],
	});
	expect(plain(cues)).toEqual([
		["Yes.", 0.1, 0.8],
		["Next scene.", 20, 0.9],
	]);
});

test("captions use the sentence box style", () => {
	const [cue] = sentenceCaptions({
		scenes: [{ startSeconds: 0, words: spoken("Hello.") }],
	});
	expect(cue.style?.background?.enabled).toBe(true);
	expect(cue.style?.background?.color).toBe("#FFFFFF");
	expect(cue.style?.placement?.verticalAlign).toBe("bottom");
});
