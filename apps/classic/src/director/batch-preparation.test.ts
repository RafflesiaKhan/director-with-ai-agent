import { expect, test } from "bun:test";
import { prepareBatchDraft } from "./batch-preparation";
import { selectSeries, saveScenePrompt } from "./illustration-plan";
import { saveDraftVersion, type DraftInput } from "@/production/project-draft";
const voice = {
	provider: "gemini" as const,
	model: "gemini-3.8-flash-tts" as const,
	actor: "Kore",
	style: "Warm storytelling",
};
function fixture() {
	const input: DraftInput = {
		expectedVersion: null,
		brief: {
			topic: "Twenty beats",
			audience: "Children",
			intent: "Story",
			targetSeconds: 80,
			language: "English",
			ratio: "16:9",
			audioMode: "narrator",
		},
		arc: "A warm day",
		notes: "Estimated",
		scenes: Array.from({ length: 20 }, (_, i) => ({
			id: null,
			name: `Scene ${i + 1}`,
			narration: `A sunny day begins.`,
			speaker: "Narrator",
			visual: `Popy in setting ${i + 1}`,
			setting: "Forest",
			characters: ["Popy"],
			media: "still",
			motion: "Gentle zoom",
			seconds: 4,
		})),
	};
	const p = saveDraftVersion(selectSeries(undefined), input);
	if (!p.series) throw new Error("Missing series fixture");
	p.series.references = [
		{
			id: "reference",
			type: "image",
			url: "https://cdn.openart.ai/reference.png",
			label: "Popy",
		},
	];
	return p;
}
test("twenty-scene review prepares missing image prompts and performances without changing clean narration", () => {
	const p = fixture(),
		ids = p.drafts[0].scenes.map((scene) => scene.id),
		before = JSON.stringify(p.drafts[0].narration);
	const next = prepareBatchDraft(p, ids, "both", voice);
	expect(next.drafts[0].scenes).toHaveLength(20);
	for (const scene of next.drafts[0].scenes) {
		expect(scene.prompts).toHaveLength(1);
		expect(scene.prompts[0].referenceIds).toEqual(["reference"]);
		expect(scene.speechPerformance?.script).toBe("A sunny day begins.");
	}
	expect(JSON.stringify(next.drafts[0].narration)).toBe(before);
	expect(p.drafts[0].scenes[0].prompts).toHaveLength(0);
	expect(prepareBatchDraft(next, ids, "both", voice)).toBe(next);
});
test("selection excludes other scenes and preserves prepared prompts and voice choices", () => {
	const p = fixture(),
		first = p.drafts[0].scenes[0];
	const prepared = saveScenePrompt(p, {
		version: 1,
		sceneId: first.id,
		text: "Keep my exact illustration direction",
		model: "nano-banana-pro",
	});
	const next = prepareBatchDraft(prepared, [first.id], "image", voice);
	expect(next.drafts[0].scenes[0].prompts[0].text).toBe(
		"Keep my exact illustration direction",
	);
	expect(next.drafts[0].scenes[1].prompts).toHaveLength(0);
	expect(next.drafts[0].scenes[0].speechPerformance).toBeUndefined();
});
test("invalid scene identities cannot silently change another scene", () => {
	const p = fixture(),
		id = p.drafts[0].scenes[0].id;
	for (const ids of [[], ["unknown"], [id, id]])
		expect(() => prepareBatchDraft(p, ids, "both", voice)).toThrow(
			"actual scenes",
		);
});
