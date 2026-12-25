import { expect, test } from "bun:test";
import { sceneVoiceoverSchema } from "@/production/contract";
import { outputPlanSchema } from "./batch-runner";
import {
	editorToolSchemas,
	editorTools,
	validateEditorTool,
} from "./editor-tool-contract";
import { voiceJobSchema } from "./generation-state";
import { validatePerformance } from "./voiceover-plan";
import { usesAudioTags } from "@/elevenlabs/elevenlabs";

const elevenlabs = {
	provider: "elevenlabs" as const,
	engine: "eleven_multilingual_v2",
	voice: "21m00Tcm4TlvDq8ikWAM",
};

test("ElevenLabs voiceovers are accepted from job to placement", () => {
	expect(
		voiceJobSchema.parse({ status: "READY", text: "Hello.", ...elevenlabs })
			.provider,
	).toBe("elevenlabs");
	expect(outputPlanSchema.shape.voice.parse(elevenlabs)?.provider).toBe(
		"elevenlabs",
	);
	expect(
		editorToolSchemas.place_scene_voiceover.parse({
			version: 1,
			sceneId: "scene-1",
			mediaId: "media-1",
			narrationText: "Hello.",
			performance: null,
			...elevenlabs,
		}).provider,
	).toBe("elevenlabs");
	expect(sceneVoiceoverSchema.shape.provider.parse("elevenlabs")).toBe(
		"elevenlabs",
	);
	expect(() => sceneVoiceoverSchema.shape.provider.parse("other")).toThrow();
});

test("ElevenLabs performance scripts keep the narration's words and only add tags", () => {
	const narration =
		"He was twenty years old. His father was dead, and every enemy was watching.";
	const performance = {
		provider: "elevenlabs" as const,
		model: "eleven_v4_turbo",
		script:
			"[low, steady voice] He was twenty years old. [short pause] His father was DEAD... [quietly, with growing tension] and every enemy was watching.",
	};
	expect(validatePerformance(narration, performance).provider).toBe(
		"elevenlabs",
	);
	expect(usesAudioTags(performance.model)).toBe(true);
	expect(() =>
		validatePerformance(narration, {
			...performance,
			script: "[curious] He was only twenty years old.",
		}),
	).toThrow("keep the saved narration's words in order");
	expect(() =>
		validatePerformance(narration, {
			...performance,
			script: `${narration} <break time="1s" />`,
		}),
	).toThrow("ignore SSML");
	expect(() =>
		validatePerformance(narration, {
			...performance,
			model: "eleven_multilingual_v2",
		}),
	).toThrow();
});

const words = [
	{ word: "Hello.", start: 0.05, end: 0.4 },
	{ word: "Again.", start: 0.6, end: 1.1 },
];

test("word timings travel from the voice job to the scene's saved voiceover", () => {
	expect(
		voiceJobSchema.parse({
			status: "READY",
			text: "Hello. Again.",
			...elevenlabs,
			words,
		}).words,
	).toEqual(words);
	expect(
		sceneVoiceoverSchema.parse({
			assetId: "a",
			elementId: "e",
			seconds: 1.2,
			text: "Hello. Again.",
			segmentIds: ["s"],
			...elevenlabs,
			words,
		}).words,
	).toEqual(words);
	const placement = {
		version: 1,
		sceneId: "scene",
		mediaId: "media",
		narrationText: "Hello. Again.",
		performance: null,
		...elevenlabs,
	};
	expect(
		validateEditorTool("place_scene_voiceover", { ...placement, words }),
	).toBe(true);
	expect(
		validateEditorTool("place_scene_voiceover", {
			...placement,
			words: [{ word: "Hello.", start: -1, end: 0.4 }],
		}),
	).toBe(false);
});

test("the Director model is never asked to send word timings", () => {
	const tool = editorTools.find(
		(item) => item.name === "place_scene_voiceover",
	);
	expect(JSON.stringify(tool?.parameters)).not.toContain("words");
});
