import type { WordTiming } from "@/production/contract";
import type { SubtitleCue, SubtitleStyleOverrides } from "./types";

/** Calm storybook look: dark text in a white rounded box near the bottom. */
export const SENTENCE_BOX_STYLE: SubtitleStyleOverrides = {
	fontFamily: "Inter",
	fontSize: 5,
	color: "#1F1F1F",
	fontWeight: "normal",
	background: {
		enabled: true,
		color: "#FFFFFF",
		// Padding scales with the font size; these match the editor's caption box text style.
		paddingX: 48,
		paddingY: 30,
		cornerRadius: 40,
	},
	placement: { verticalAlign: "bottom", marginVerticalRatio: 0.06 },
};

/** Captioned-explainer look: white bold words in a dark box, the spoken word in yellow. */
export const KARAOKE_STYLE: SubtitleStyleOverrides = {
	fontFamily: "Inter",
	fontSize: 5,
	color: "#FFFFFF",
	fontWeight: "bold",
	background: {
		enabled: true,
		color: "#111111",
		paddingX: 48,
		paddingY: 30,
		cornerRadius: 40,
	},
	placement: { verticalAlign: "bottom", marginVerticalRatio: 0.06 },
};

const DEFAULT_MAX_WORDS = 14;
/** Gaps shorter than this are bridged so the box does not flicker between sentences. */
const BRIDGE_SECONDS = 0.6;
const MIN_SECONDS = 0.8;

const endsSentence = (word: string) => /[.!?…]["'”’)]*$/.test(word);
const endsPhrase = (word: string) => /[,;:—–]["'”’)]*$/.test(word);

function groups(words: WordTiming[], maxWords: number) {
	const result: WordTiming[][] = [];
	let current: WordTiming[] = [];
	for (const word of words) {
		current.push(word);
		if (endsSentence(word.word)) {
			result.push(current);
			current = [];
		} else if (current.length >= maxWords) {
			// Prefer to break after the last comma, semicolon or dash.
			const cut = current.findLastIndex((item) => endsPhrase(item.word));
			if (cut >= 0 && cut < current.length - 1) {
				result.push(current.slice(0, cut + 1));
				current = current.slice(cut + 1);
			} else {
				result.push(current);
				current = [];
			}
		}
	}
	if (current.length) result.push(current);
	return result;
}

/**
 * Sentence captions from each scene's voiceover word timings. `startSeconds` is
 * where the scene's voiceover clip starts on the timeline; word times are
 * relative to that audio.
 */
export function sentenceCaptions({
	scenes,
	maxWords = DEFAULT_MAX_WORDS,
	style = SENTENCE_BOX_STYLE,
}: {
	scenes: { startSeconds: number; words: WordTiming[] }[];
	maxWords?: number;
	style?: SubtitleStyleOverrides;
}): (SubtitleCue & { words: WordTiming[] })[] {
	const spans = scenes.flatMap(({ startSeconds, words }) =>
		groups(words, maxWords).map((group) => ({
			text: group.map((item) => item.word).join(" "),
			start: startSeconds + group[0].start,
			end: startSeconds + group[group.length - 1].end,
			words: group.map((item) => ({
				...item,
				start: startSeconds + item.start,
				end: startSeconds + item.end,
			})),
		})),
	);
	return spans.map((span, index) => {
		const next = spans[index + 1]?.start ?? Number.POSITIVE_INFINITY;
		let end = next - span.end < BRIDGE_SECONDS ? next : span.end;
		end = Math.min(next, Math.max(end, span.start + MIN_SECONDS));
		return {
			text: span.text,
			startTime: span.start,
			duration: end - span.start,
			style,
			words: span.words,
		};
	});
}
