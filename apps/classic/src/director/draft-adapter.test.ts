import { expect, mock, test } from "bun:test";
import { createDraftAdapter, draftForAgent } from "./draft-adapter";
import { createEditorDispatcher } from "./editor-dispatcher";
import { editorTools, isEditorReadTool } from "./editor-tool-contract";
import type { Placeholder } from "./editor-tool-contract";
import { withEditPlan } from "@/editing/plan-state";
import { productionDraftSchema, type Production } from "@/production/contract";
import {
	activeDraft,
	placedDraft,
	type DraftInput,
} from "@/production/project-draft";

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
	notes: "Timing is estimated",
	scenes: [0, 1].map((index) => ({
		id: null,
		name: `Scene ${index + 1}`,
		narration: index === 0 ? "Popy found an apple." : "She shared it.",
		speaker: "narrator",
		visual: "A panda shares an apple.",
		setting: "Forest",
		characters: ["Popy"],
		media: "still",
		motion: "slow zoom",
		seconds: 4,
	})),
};
function fixture() {
	let production: Production | undefined;
	const save = mock((next: Production) => {
		production = next;
	});
	const place = mock((scenes: Placeholder[], next: Production) => {
		production = placedDraft(
			next,
			next.activeVersion,
			scenes.map((scene, index) => ({
				storySceneId: scene.storySceneId ?? "",
				elementId: `clip-${index}`,
			})),
		);
		return { created: scenes };
	});
	const adapter = createDraftAdapter({ read: () => production, save, place });
	return { adapter, save, place, production: () => production };
}
test("saving drafts never places clips; revision preserves narration/visual separation and prior versions", () => {
	const f = fixture();
	expect(f.adapter("read_draft", {})).toMatchObject({ draft: null });
	f.adapter("save_draft", input);
	const draft = activeDraft(f.production());
	expect(draft?.narration[0].text).toBe("Popy found an apple.");
	expect(f.place).not.toHaveBeenCalled();
	f.adapter("save_draft", {
		...input,
		expectedVersion: 1,
		scenes: input.scenes.map((scene, index) => ({
			...scene,
			id: draft?.scenes[index].id,
			visual: "Panda in a sunny forest.",
		})),
	});
	expect(f.production()?.drafts).toHaveLength(2);
	expect(activeDraft(f.production())?.scenes[0].id).toBe(draft?.scenes[0].id);
	expect(f.production()?.drafts[0].scenes[0].visual).toBe(
		input.scenes[0].visual,
	);
});
test("placement uses only exact saved IDs, order and timing and rejects stale or repeated requests", () => {
	const f = fixture();
	expect(() => f.adapter("place_draft", { version: 1 })).toThrow("missing");
	f.adapter("save_draft", input);
	expect(() => f.adapter("place_draft", { version: 2 })).toThrow(
		"version changed",
	);
	expect(f.place).not.toHaveBeenCalled();
	const draft = activeDraft(f.production());
	if (!draft) throw new Error("Missing saved draft");
	f.adapter("place_draft", { version: 1 });
	expect(f.place.mock.calls[0][0]).toEqual(
		draft.scenes.map((scene, index) => ({
			name: scene.name ?? `Scene ${index + 1}`,
			seconds: scene.estimatedSeconds,
			storySceneId: scene.id,
		})),
	);
	expect(activeDraft(f.production())?.scenes[1].elementId).toBe("clip-1");
	expect(() => f.adapter("place_draft", { version: 1 })).toThrow("already");
	expect(() =>
		f.adapter("save_draft", { ...input, expectedVersion: 1 }),
	).toThrow("reconciliation");
	expect(f.place).toHaveBeenCalledTimes(1);
});
test("invalid or stale draft saves leave the previous draft intact", () => {
	const f = fixture();
	f.adapter("save_draft", input);
	for (const bad of [
		input,
		{
			...input,
			expectedVersion: 1,
			scenes: [{ ...input.scenes[0], narration: "[Visual: panda]" }],
		},
	])
		expect(() => f.adapter("save_draft", bad)).toThrow();
	expect(f.save).toHaveBeenCalledTimes(1);
});
test("dispatcher journals draft mutations once and rejects changed revision", async () => {
	const f = fixture();
	let revision = "1";
	const target = () => ({ projectId: "p", sceneId: "s", revision });
	const dispatch = createEditorDispatcher({
		target,
		read: () => ({}),
		create: () => {},
		undo: () => {},
		extension: (name, args) => {
			const result = f.adapter(name, args);
			revision = "2";
			return result;
		},
	});
	const call = {
		id: crypto.randomUUID(),
		name: "save_draft",
		args: input,
		target: target(),
	};
	const receipt = await dispatch(call);
	expect(receipt.error).toBeUndefined();
	expect(await dispatch(call)).toEqual(receipt);
	expect(f.save).toHaveBeenCalledTimes(1);
	expect(
		(await dispatch({ ...call, id: crypto.randomUUID() })).error,
	).toContain("changed");
});
test("draft tools expose strict object schemas to both providers and read-only discovery remains classified correctly", () => {
	for (const name of ["read_draft", "save_draft", "place_draft"]) {
		const tool = editorTools.find((tool) => tool.name === name);
		expect(tool?.parameters).toMatchObject({
			type: "object",
			additionalProperties: false,
		});
	}
	expect(isEditorReadTool("read_draft")).toBe(true);
	expect(isEditorReadTool("save_draft")).toBe(false);
	expect(isEditorReadTool("place_draft")).toBe(false);
});
test("read_draft leaves the applied pass record out and reports its counts", () => {
	const f = fixture();
	f.adapter("save_draft", input);
	const withApplied = withEditPlan(f.production() as Production, 1, {
		version: 1,
		note: "Tighten",
		edits: [],
		applied: {
			trackIds: ["t1", "t2"],
			elements: Array.from({ length: 500 }, (_, index) => ({
				trackId: "t1",
				elementId: `el-${index}`,
			})),
			keyframes: Array.from({ length: 300 }, (_, index) => ({
				trackId: "t1",
				elementId: `el-${index}`,
				propertyPath: "transform.scale",
				keyframeId: `kf-${index}`,
			})),
			replaced: [],
		},
	});
	const adapter = createDraftAdapter({
		read: () => withApplied,
		save: f.save,
		place: f.place,
	});
	const result = adapter("read_draft", {}) as {
		draft: { editPlan: Record<string, unknown> };
	};
	expect(result.draft.editPlan).not.toHaveProperty("applied");
	expect(result.draft.editPlan).toMatchObject({
		version: 1,
		note: "Tighten",
		edits: [],
	});
	expect(result.draft).toMatchObject({
		editPlanApplied: { clips: 500, tracks: 2, keyframes: 300 },
	});
	expect(() =>
		productionDraftSchema.nullable().parse(result.draft),
	).not.toThrow();
	expect(draftForAgent(undefined)).toBeNull();
	const plain = activeDraft(f.production());
	if (!plain) throw new Error("no draft");
	expect(draftForAgent(plain)).toBe(plain);
	expect(JSON.stringify(result).length).toBeLessThan(2000);
	expect(activeDraft(withApplied)?.editPlan?.applied?.elements).toHaveLength(
		500,
	);
});
