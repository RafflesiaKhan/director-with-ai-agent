import { expect, test } from "bun:test";
import {
	alignmentToWords,
	forcedAlignmentToWords,
} from "@/elevenlabs/word-timings";

/** Builds an ElevenLabs-style alignment where each character lasts 0.1 s. */
function alignment(text: string) {
	const characters = [...text];
	return {
		characters,
		character_start_times_seconds: characters.map((_, index) => index / 10),
		character_end_times_seconds: characters.map((_, index) => (index + 1) / 10),
	};
}

test("groups characters into words with their first start and last end", () => {
	expect(alignmentToWords(alignment("Hi there."))).toEqual([
		{ word: "Hi", start: 0, end: 0.2 },
		{ word: "there.", start: 0.3, end: 0.9 },
	]);
});

test("audio tags are not spoken, so they are left out", () => {
	expect(
		alignmentToWords(
			alignment("[quiet, reflective] Rest now [short pause] friend"),
		).map((word) => word.word),
	).toEqual(["Rest", "now", "friend"]);
});

test("line breaks and repeated spaces separate words without creating empty ones", () => {
	expect(
		alignmentToWords(alignment("one\n\ntwo   three")).map((word) => word.word),
	).toEqual(["one", "two", "three"]);
});

test("rejects alignments whose lists do not line up", () => {
	expect(() =>
		alignmentToWords({
			characters: ["a", "b"],
			character_start_times_seconds: [0],
			character_end_times_seconds: [0.1, 0.2],
		}),
	).toThrow("alignment");
});

test("forced alignment keeps the script's words and drops the spaces between them", () => {
	expect(
		forcedAlignmentToWords({
			words: [
				{ text: "Young", start: 0.12, end: 0.5, loss: 0.1 },
				{ text: " ", start: 0.5, end: 0.55, loss: 0 },
				{ text: "Alexander ", start: 0.55, end: 1.2, loss: 0.2 },
			],
		}),
	).toEqual([
		{ word: "Young", start: 0.12, end: 0.5 },
		{ word: "Alexander", start: 0.55, end: 1.2 },
	]);
});
