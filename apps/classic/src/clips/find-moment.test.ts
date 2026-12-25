import { expect, test } from "bun:test";
import {
	snapToPhrases,
	toPhrases,
	transcriptPage,
	trimFor,
	PHRASES_PER_PAGE,
} from "./find-moment";

const phrases = toPhrases([
	{ text: "  Welcome back.  ", start: 0, end: 2.4 },
	{ text: "", start: 2.4, end: 2.5 },
	{ text: "Today we set up the router.", start: 3.1, end: 6 },
	{ text: "First open the settings\npage.", start: 6.2, end: 9.04 },
	{ text: "Then save.", start: 9.5, end: 11 },
]);

test("phrases are cleaned, numbered and empty ones dropped", () => {
	expect(phrases.map((p) => [p.i, p.text])).toEqual([
		[0, "Welcome back."],
		[1, "Today we set up the router."],
		[2, "First open the settings page."],
		[3, "Then save."],
	]);
});

test("a range in the middle of phrases widens to whole phrases with room", () => {
	const cut = snapToPhrases(phrases, 4, 7, 12);
	expect(cut).toMatchObject({
		firstPhrase: 1,
		lastPhrase: 2,
		start: 2.9,
		end: 9.34,
		text: "Today we set up the router. First open the settings page.",
	});
});

test("breathing room never reaches into a neighbouring phrase", () => {
	const tight = toPhrases([
		{ text: "a", start: 0, end: 1 },
		{ text: "b", start: 1.05, end: 3 },
		{ text: "c", start: 3.1, end: 5 },
	]);
	expect(snapToPhrases(tight, 1.5, 2.5, 5)).toMatchObject({
		start: 1,
		end: 3.05,
	});
});

test("overlapping Whisper phrases do not push the cut inside the phrase", () => {
	const overlap = toPhrases([
		{ text: "a", start: 0, end: 4 },
		{ text: "b", start: 3, end: 6 },
		{ text: "c", start: 5.5, end: 8 },
	]);
	const cut = snapToPhrases(overlap, 4.5, 5, 8);
	expect(cut.start).toBe(3);
	expect(cut.end).toBe(6);
});

test("touching phrases: the end stops short of the next phrase", () => {
	const touching = toPhrases([
		{ text: "address", start: 8.32, end: 12.24 },
		{ text: "password", start: 12.24, end: 15.92 },
		{ text: "finally", start: 15.92, end: 18.96 },
	]);
	expect(snapToPhrases(touching, 12.24, 15.92, 23)).toMatchObject({
		start: 12.24,
		end: 15.87,
	});
});

test("the cut stays inside the source", () => {
	expect(snapToPhrases(phrases, 0, 1, 12).start).toBe(0);
	expect(snapToPhrases(phrases, 10, 10.5, 11.1).end).toBe(11.1);
});

test("a range with no speech or backwards is refused", () => {
	expect(() => snapToPhrases(phrases, 11.5, 12, 12)).toThrow("No speech");
	expect(() => snapToPhrases(phrases, 5, 4, 12)).toThrow("after the start");
});

test("trim cuts the source before and after the clip", () => {
	expect(trimFor(2.9, 9.34, 12)).toEqual({
		trimStart: 2.9,
		duration: 9.34 - 2.9,
		trimEnd: 12 - 9.34,
	});
});

test("long transcripts come in pages", () => {
	const many = toPhrases(
		Array.from({ length: 450 }, (_, i) => ({
			text: `p${i}`,
			start: i,
			end: i + 1,
		})),
	);
	expect(transcriptPage(many, 0)).toMatchObject({
		total: 450,
		nextOffset: PHRASES_PER_PAGE,
	});
	expect(transcriptPage(many, 400)).toMatchObject({ nextOffset: null });
	expect(transcriptPage(many, 400).phrases).toHaveLength(50);
});
