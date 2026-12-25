import { expect, test } from "bun:test";
import {
	sceneSpeech,
	linkedVoiceover,
	voiceoverOverflow,
	saveSpeechPerformance,
	validatePerformance,
	voiceoverWithWords,
} from "./voiceover-plan";
import { saveDraftVersion, placedDraft } from "@/production/project-draft";
import type { Production, SceneVoiceover } from "@/production/contract";

function fixture(): Production {
	const p = saveDraftVersion(undefined, {
		expectedVersion: null,
		brief: {
			topic: "Popy",
			audience: "Children",
			intent: "Story",
			targetSeconds: 4,
			language: "English",
			ratio: "16:9",
			audioMode: "narrator",
		},
		arc: "An apple",
		notes: "Warm voice; allow a short pause.",
		scenes: [
			{
				id: null,
				name: "Forest",
				narration: "Popy finds a shiny apple.",
				speaker: "Narrator",
				visual: "Never speak this visual direction",
				setting: "Forest",
				characters: ["Popy"],
				media: "still",
				motion: "Slow zoom",
				seconds: 4,
			},
		],
	});
	return placedDraft(p, 1, [
		{ storySceneId: p.drafts[0].scenes[0].id, elementId: "visual-1" },
	]);
}
function voice(p: Production): SceneVoiceover {
	return {
		assetId: "audio-1",
		elementId: "voice-clip",
		seconds: 2.3,
		text: "Popy finds a shiny apple.",
		segmentIds: p.drafts[0].scenes[0].narrationSegmentIds,
		provider: "voice-studio",
		engine: "omnivoice",
		voice: "default",
	};
}
test("scene speech uses only saved spoken text and refuses missing or stale scene context", () => {
	const p = fixture(),
		scene = p.drafts[0].scenes[0];
	expect(sceneSpeech(p, 1, scene.id).text).toBe("Popy finds a shiny apple.");
	expect(() => sceneSpeech(p, 2, scene.id)).toThrow("version changed");
	expect(() => sceneSpeech(p, 1, "missing")).toThrow("timeline first");
	delete scene.elementId;
	expect(() => sceneSpeech(p, 1, scene.id)).toThrow("timeline first");
});
test("visual directions, missing narration, silence and multiple speakers cannot become a single narrator request", () => {
	for (const kind of ["direction", "missing", "silent", "multiple"] as const) {
		const p = fixture(),
			draft = p.drafts[0],
			scene = draft.scenes[0];
		if (kind === "direction") draft.narration[0].text = "[pause] Say this";
		if (kind === "missing") scene.narrationSegmentIds = ["missing"];
		if (kind === "silent") draft.brief.audioMode = "none";
		if (kind === "multiple") {
			draft.narration.push({ id: "other", text: "Hello", speaker: "Popy" });
			scene.narrationSegmentIds.push("other");
		}
		expect(() => sceneSpeech(p, 1, scene.id)).toThrow();
	}
});
test("audio placement records measured speech without changing visual timing or image links", () => {
	const p = fixture(),
		scene = p.drafts[0].scenes[0];
	scene.acceptedAssetId = "image-1";
	const next = linkedVoiceover(p, 1, scene.id, voice(p));
	expect(next.drafts[0].scenes[0]).toMatchObject({
		elementId: "visual-1",
		acceptedAssetId: "image-1",
		estimatedSeconds: 4,
		timingSource: "estimated",
		voiceover: { assetId: "audio-1", seconds: 2.3 },
	});
	expect(p.drafts[0].scenes[0].voiceover).toBeUndefined();
	expect(() => linkedVoiceover(next, 1, scene.id, voice(p))).toThrow(
		"already has a voiceover",
	);
});
test("stale narration and segment identities cannot be attached to a scene", () => {
	const p = fixture(),
		id = p.drafts[0].scenes[0].id;
	expect(() =>
		linkedVoiceover(p, 1, id, { ...voice(p), text: "Different words" }),
	).toThrow("narration changed");
	expect(() =>
		linkedVoiceover(p, 1, id, { ...voice(p), segmentIds: ["different"] }),
	).toThrow("narration changed");
});
test("longer measured audio is allowed and reports its overflow; invalid durations still fail", () => {
	expect(voiceoverOverflow(2.3, 4)).toBe(0);
	expect(voiceoverOverflow(25.5, 22)).toBeCloseTo(3.5);
	for (const seconds of [0, -1, NaN, Infinity, 601])
		expect(() => voiceoverOverflow(seconds, 1000)).toThrow("measured duration");
});

const performance = {
	provider: "gemini" as const,
	model: "gemini-3.8-flash-tts" as const,
	voice: "Kore",
	style: "Soft, warm storytelling with a curious mood.",
	script: "Popy finds <short pause> a shiny apple.",
};
test("performance saves actor/style/verified inline cues separately without changing canonical words or visual links", () => {
	const p = fixture(),
		scene = p.drafts[0].scenes[0];
	const next = saveSpeechPerformance(p, 1, scene.id, performance);
	expect(next.drafts[0].scenes[0].speechPerformance).toEqual(performance);
	expect(next.drafts[0].narration[0].text).toBe("Popy finds a shiny apple.");
	expect(next.drafts[0].scenes[0].elementId).toBe("visual-1");
	expect(p.drafts[0].scenes[0].speechPerformance).toBeUndefined();
	const attached = linkedVoiceover(next, 1, scene.id, {
		...voice(next),
		provider: "gemini",
		performance,
	});
	expect(attached.drafts[0].scenes[0].voiceover?.provider).toBe("gemini");
	expect(() =>
		saveSpeechPerformance(attached, 1, scene.id, performance),
	).toThrow("already has audio");
});
test("unsupported cues, rewritten words, unknown actors and changed performance cannot attach", () => {
	const p = fixture(),
		scene = p.drafts[0].scenes[0];
	for (const script of [
		"Popy <pause time=5> finds a shiny apple.",
		"Popy finds <short pause> a green apple.",
	])
		expect(() =>
			validatePerformance("Popy finds a shiny apple.", {
				...performance,
				script,
			}),
		).toThrow();
	expect(() =>
		validatePerformance("Popy finds a shiny apple.", {
			...performance,
			voice: "invented",
		}),
	).toThrow("supported Gemini voice");
	const next = saveSpeechPerformance(p, 1, scene.id, performance);
	expect(() =>
		linkedVoiceover(next, 1, scene.id, {
			...voice(next),
			provider: "gemini",
			performance: { ...performance, style: "Whisper" },
		}),
	).toThrow("performance changed");
	p.drafts[0].narration[0].text = "Popy finds <short pause> a shiny apple.";
	expect(() => sceneSpeech(p, 1, scene.id)).toThrow("direction");
});

test("word timings can be added to an existing voiceover without touching anything else", () => {
	const p = fixture(),
		scene = p.drafts[0].scenes[0];
	const words = [{ word: "Popy", start: 0.1, end: 0.4 }];
	expect(() => voiceoverWithWords(p, 1, scene.id, words)).toThrow(
		"no voiceover",
	);
	const placed = linkedVoiceover(p, 1, scene.id, voice(p));
	const next = voiceoverWithWords(placed, 1, scene.id, words);
	expect(next.drafts[0].scenes[0].voiceover).toEqual({
		...voice(p),
		words,
	});
	expect(placed.drafts[0].scenes[0].voiceover?.words).toBeUndefined();
	expect(() =>
		voiceoverWithWords(placed, 1, scene.id, [
			{ word: "Popy", start: 3, end: 3.2 },
		]),
	).toThrow("longer than the voiceover");
});
