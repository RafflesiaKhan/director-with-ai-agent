import { expect, test } from "bun:test";
import {
	activeDraft,
	saveDraftVersion,
	placedDraft,
	type DraftInput,
} from "../project-draft";
import { productionSchema } from "../contract";
const input: DraftInput = {
	expectedVersion: null,
	brief: {
		topic: "Sharing",
		audience: "children",
		intent: "story",
		targetSeconds: 8,
		language: "English",
		ratio: "16:9",
		audioMode: "narrator",
	},
	arc: "Find and share",
	notes: "Estimated timing",
	scenes: [
		{
			id: null,
			name: "Scene 1",
			narration: "Popy found an apple.",
			speaker: "narrator",
			visual: "A panda finds an apple.",
			setting: "Forest",
			characters: ["Popy"],
			media: "still",
			motion: "slow zoom",
			seconds: 4,
		},
		{
			id: null,
			name: "Scene 2",
			narration: "She shared it with a friend.",
			speaker: "narrator",
			visual: "Two friends share an apple.",
			setting: "Forest",
			characters: ["Popy", "Friend"],
			media: "still",
			motion: "slow pan",
			seconds: 4,
		},
	],
};
test("draft conversion keeps narration separate and survives JSON schema roundtrip", () => {
	const result = saveDraftVersion(undefined, input);
	const draft = activeDraft(
		productionSchema.parse(JSON.parse(JSON.stringify(result))),
	);
	expect(draft?.narration[0].text).toBe("Popy found an apple.");
	expect(draft?.scenes[0].visual).toContain("panda");
	expect(draft?.scenes[0].timingSource).toBe("estimated");
});
test("version conflicts and narration directions do not overwrite previous work", () => {
	const result = saveDraftVersion(undefined, input);
	expect(() => saveDraftVersion(result, input)).toThrow("version changed");
	expect(() =>
		saveDraftVersion(undefined, {
			...input,
			scenes: [{ ...input.scenes[0], narration: "[Visual: a panda]" }],
		}),
	).toThrow("direction");
	expect(result.drafts).toHaveLength(1);
});
test("draft revisions retain history and scene IDs when explicitly supplied", () => {
	const result = saveDraftVersion(undefined, input),
		draft = activeDraft(result);
	if (!draft) throw new Error("missing");
	const revised = saveDraftVersion(result, {
		...input,
		expectedVersion: 1,
		scenes: input.scenes.map((scene, index) => ({
			...scene,
			id: draft.scenes[index].id,
		})),
	});
	expect(revised.drafts).toHaveLength(2);
	expect(activeDraft(revised)?.scenes[0].id).toBe(draft.scenes[0].id);
});
test("placement links are exact and block unsafe revisions of placed work", () => {
	const result = saveDraftVersion(undefined, input),
		draft = activeDraft(result);
	if (!draft) throw new Error("missing");
	const links = draft.scenes.map((scene, index) => ({
		storySceneId: scene.id,
		elementId: `clip-${index}`,
	}));
	expect(() => placedDraft(result, 1, links.slice(0, 1))).toThrow("links");
	const placed = placedDraft(result, 1, links);
	expect(activeDraft(placed)?.scenes[0].elementId).toBe("clip-0");
	expect(() =>
		saveDraftVersion(placed, { ...input, expectedVersion: 1 }),
	).toThrow("reconciliation");
});
test("unknown and duplicate scene IDs are rejected", () => {
	const result = saveDraftVersion(undefined, input),
		draft = activeDraft(result);
	if (!draft) throw new Error("missing");
	expect(() =>
		saveDraftVersion(result, {
			...input,
			expectedVersion: 1,
			scenes: [{ ...input.scenes[0], id: "invented" }],
		}),
	).toThrow("does not belong");
	expect(() =>
		saveDraftVersion(result, {
			...input,
			expectedVersion: 1,
			scenes: input.scenes.map((scene) => ({
				...scene,
				id: draft.scenes[0].id,
			})),
		}),
	).toThrow("duplicate");
});
