import { describe, expect, test } from "bun:test";
import type { ProductionDraft } from "@/production/contract";
import type { AppliedEdits, Edit, EditPlan } from "./contract";
import { editPlanToSave, mergeEditPlan } from "./plan-merge";

const edit = (id: string, sceneId?: string, kind: Edit["kind"] = "emphasis") =>
	({
		id,
		kind,
		...(sceneId && { sceneId, wordIndex: 0 }),
		...(kind === "captions" && { treatment: "karaoke" as const }),
		enabled: true,
		why: "",
	}) as Edit;

const applied: AppliedEdits = {
	trackIds: ["t1"],
	elements: [{ trackId: "t1", elementId: "e1" }],
	keyframes: [],
	replaced: [],
};

const current: EditPlan = {
	version: 3,
	note: "old",
	edits: [
		edit("cap", undefined, "captions"),
		edit("a1", "s1"),
		edit("b1", "s2"),
		{ ...edit("b2", "s2"), enabled: false },
	],
	applied,
};

const ids = (plan: EditPlan) => plan.edits.map((item) => item.id);
const input = (edits: Omit<Edit, "enabled">[]) => ({
	note: null,
	replaceScenes: null,
	edits,
});

describe("mergeEditPlan", () => {
	test("replaces the whole plan when no scenes are named", () => {
		const plan = mergeEditPlan(current, input([edit("n1", "s1")]));
		expect(ids(plan)).toEqual(["n1"]);
	});

	test("a null note keeps the earlier note; a new note replaces it", () => {
		expect(mergeEditPlan(current, input([])).note).toBe("old");
		expect(
			mergeEditPlan(current, { ...input([]), replaceScenes: ["s1"] }).note,
		).toBe("old");
		expect(mergeEditPlan(current, { ...input([]), note: "new" }).note).toBe(
			"new",
		);
		expect(mergeEditPlan(undefined, input([])).note).toBeUndefined();
	});

	test("an empty replaceScenes keeps every scene and replaces only the whole-video kinds sent", () => {
		const plan = mergeEditPlan(current, {
			note: null,
			replaceScenes: [],
			edits: [edit("cap2", undefined, "captions")],
		});
		expect(ids(plan)).toEqual(["a1", "b1", "b2", "cap2"]);
		expect(plan.edits.map((item) => item.enabled)).toEqual([
			true,
			true,
			false,
			true,
		]);
	});

	test("a scene note keeps other scenes and the captions edit", () => {
		const plan = mergeEditPlan(current, {
			note: "make scene 2 tense",
			replaceScenes: ["s2"],
			edits: [edit("n2", "s2")],
		});
		expect(ids(plan)).toEqual(["cap", "a1", "n2"]);
		expect(plan.note).toBe("make scene 2 tense");
	});

	test("a scene note with its own captions edit replaces the old one", () => {
		const plan = mergeEditPlan(current, {
			note: null,
			replaceScenes: ["s2"],
			edits: [edit("cap2", undefined, "captions")],
		});
		expect(ids(plan)).toEqual(["a1", "cap2"]);
	});

	test("keeps the applied record and bumps the version", () => {
		const plan = mergeEditPlan(current, input([]));
		expect(plan.version).toBe(4);
		expect(plan.applied).toEqual(applied);
		expect(mergeEditPlan(undefined, input([])).version).toBe(1);
		expect(mergeEditPlan(undefined, input([])).applied).toBeUndefined();
	});

	test("new edits are enabled", () => {
		const { enabled: _, ...fresh } = edit("n1", "s1");
		const plan = mergeEditPlan(current, {
			note: null,
			replaceScenes: ["s1"],
			edits: [fresh],
		});
		expect(plan.edits.find((item) => item.id === "n1")?.enabled).toBe(true);
		expect(plan.edits.find((item) => item.id === "b2")?.enabled).toBe(false);
	});
});

describe("editPlanToSave", () => {
	const draft = { version: 2, editPlan: current } as ProductionDraft;
	const input = (fields: Record<string, unknown> = {}) => ({
		version: 2,
		note: null,
		replaceScenes: null,
		styleId: null,
		edits: [
			{
				id: "m1",
				kind: "music" as const,
				sceneId: null,
				wordIndex: null,
				lastWord: null,
				cutBefore: null,
				text: null,
				treatment: null,
				transition: null,
				sound: null,
				musicId: "track",
				lead: null,
				block: null,
				why: "bed",
				...fields,
			},
		],
	});
	const track = {
		id: "track",
		provider: "openverse",
		title: "Calm",
		creator: "A",
		url: "https://example.com/t",
		audioUrl: "https://example.com/t.mp3",
		license: "CC BY",
		licenseUrl: "https://example.com/l",
		attribution: "Calm by A",
	};
	const find = (id: string) => (id === "track" ? track : undefined);

	test("a stale version is refused as a value", () => {
		expect(editPlanToSave(draft, { ...input(), version: 1 }, find)).toEqual({
			saved: false,
			error: "The draft changed; read_draft again before saving the edit plan.",
		});
		expect(editPlanToSave(undefined, input(), find)).toMatchObject({
			saved: false,
		});
	});

	test("music not found in this turn is refused as a value", () => {
		expect(editPlanToSave(draft, input({ musicId: "other" }), find)).toEqual({
			saved: false,
			error: "Music “other” was not found by search_music in this turn.",
		});
	});

	test("an invalid plan is refused as a value", () => {
		const twice = input();
		twice.edits.push({ ...twice.edits[0] });
		expect(editPlanToSave(draft, twice, find)).toEqual({
			saved: false,
			error: "Edit “m1”: id: Duplicate edit id “m1”.",
		});
	});

	test("an edit in a scene not named in replaceScenes is refused as a value", () => {
		const outside = {
			...input({
				kind: "emphasis",
				sceneId: "s1",
				wordIndex: 0,
				musicId: null,
			}),
			replaceScenes: ["s2"],
		};
		expect(editPlanToSave(draft, outside, find)).toEqual({
			saved: false,
			error: "Edit “m1” is in a scene not named in replaceScenes.",
		});
		expect(
			editPlanToSave(draft, { ...outside, replaceScenes: ["s1"] }, find),
		).toHaveProperty("plan");
		expect(
			editPlanToSave(draft, { ...input(), replaceScenes: [] }, find),
		).toHaveProperty("plan");
	});

	test("sound ids from search_sfx lose their sfx-kit: prefix", () => {
		const next = editPlanToSave(
			draft,
			input({
				kind: "sound",
				sceneId: "s1",
				musicId: null,
				sound: "sfx-kit:whoosh-fast-soft",
			}),
			find,
		);
		expect(next).toMatchObject({
			plan: { edits: [{ id: "m1", sound: "whoosh-fast-soft" }] },
		});
	});

	test("captions and music are whole-video edits: a sceneId is dropped", () => {
		const next = editPlanToSave(
			draft,
			{
				...input({ sceneId: "s2" }),
				replaceScenes: ["s2"],
				edits: [
					input({ sceneId: "s2" }).edits[0],
					{
						...input().edits[0],
						id: "c1",
						kind: "captions" as const,
						sceneId: "s2",
						musicId: null,
						treatment: "karaoke" as const,
					},
				],
			},
			find,
		);
		if (!("plan" in next)) throw new Error(next.error);
		expect(ids(next.plan)).toEqual(["a1", "m1", "c1"]);
		for (const item of next.plan.edits.slice(1))
			expect(item.sceneId).toBeUndefined();
	});

	test("a valid save returns the merged plan with the found music", () => {
		const next = editPlanToSave(draft, input(), find);
		expect(next).toMatchObject({
			plan: { version: 4, edits: [{ id: "m1", music: track, enabled: true }] },
		});
	});
});
