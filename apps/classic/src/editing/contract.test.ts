import { expect, test } from "bun:test";
import { productionDraftSchema } from "../production/contract";
import { editPlanSchema } from "./contract";

const base = { why: "because" };
const edits = [
	{ id: "e1", kind: "captions", treatment: "karaoke", ...base },
	{ id: "e2", kind: "hook", sceneId: "s1", text: "Wait for it", ...base },
	{ id: "e3", kind: "emphasis", sceneId: "s1", wordIndex: 3, ...base },
	{ id: "e4", kind: "zoom-punch", sceneId: "s1", wordIndex: 5, ...base },
	{
		id: "e5",
		kind: "transition",
		sceneId: "s2",
		transition: "dip",
		...base,
	},
	{ id: "e6", kind: "sound", sceneId: "s2", sound: "whoosh-1", ...base },
];

const musicItem = {
	id: "m1",
	provider: "openverse",
	title: "Calm",
	creator: "Someone",
	url: "https://example.com/m1",
	audioUrl: "https://example.com/m1.mp3",
	license: "CC0",
	licenseUrl: "https://example.com/cc0",
	attribution: "Calm by Someone",
	duration: 30,
};

function plan(edit: Record<string, unknown>) {
	return { version: 1, edits: [edit] };
}

test("parses a plan with one edit of every kind", () => {
	const result = editPlanSchema.parse({ version: 1, edits });
	expect(result.edits).toHaveLength(6);
	expect(result.edits.every((edit) => edit.enabled === true)).toBe(true);
});

test("rejects an emphasis without a word", () => {
	const result = editPlanSchema.safeParse(
		plan({ ...edits[2], wordIndex: undefined }),
	);
	expect(result.success).toBe(false);
});

test("rejects captions without a treatment", () => {
	const result = editPlanSchema.safeParse(
		plan({ ...edits[0], treatment: undefined }),
	);
	expect(result.success).toBe(false);
});

test("rejects a sound without a sound id", () => {
	const result = editPlanSchema.safeParse(
		plan({ ...edits[5], sound: undefined }),
	);
	expect(result.success).toBe(false);
});

test("a draft without an edit plan still parses", () => {
	const draft = {
		version: 1,
		brief: {
			topic: "t",
			audience: "a",
			intent: "i",
			targetSeconds: 30,
			language: "en",
			ratio: "16:9",
			audioMode: "narrator",
		},
		arc: "",
		narration: [],
		scenes: [],
		notes: "",
	};
	const parsed = productionDraftSchema.parse(draft);
	expect(parsed.editPlan).toBeUndefined();
	expect(
		productionDraftSchema.parse({ ...draft, editPlan: { version: 1, edits } })
			.editPlan?.edits,
	).toHaveLength(6);
});

test("rejects duplicate edit ids, naming the id", () => {
	const result = editPlanSchema.safeParse({
		version: 1,
		edits: [edits[1], { ...edits[2], id: "e2" }],
	});
	expect(result.success).toBe(false);
	expect(result.error?.issues.map((issue) => issue.message)).toEqual([
		"Duplicate edit id “e2”.",
	]);
});

test("music needs a music item", () => {
	const result = editPlanSchema.safeParse(
		plan({ id: "m", kind: "music", ...base }),
	);
	expect(result.success).toBe(false);
});

test("parses a plan with a music edit", () => {
	const result = editPlanSchema.parse(
		plan({ id: "m", kind: "music", music: musicItem, ...base }),
	);
	expect(result.edits[0].music?.id).toBe("m1");
});

test("cards and callouts need their anchors, a block of their kind and short text", () => {
	const issues = (edit: Record<string, unknown>) =>
		editPlanSchema
			.safeParse(plan({ ...edit, ...base }))
			.error?.issues.map((issue) => issue.message) ?? [];
	expect(
		issues({
			id: "c",
			kind: "card",
			sceneId: "s1",
			text: "Why?",
			block: "hw-title",
		}),
	).toEqual([]);
	expect(issues({ id: "c", kind: "card", sceneId: "s1" })).toEqual([
		"card needs text",
	]);
	expect(
		issues({ id: "k", kind: "callout", sceneId: "s1", text: "You" }),
	).toEqual(["callout needs wordIndex"]);
	expect(
		issues({
			id: "c",
			kind: "card",
			sceneId: "s1",
			text: "Why?",
			block: "lt-soft-pill",
		}),
	).toEqual(["lt-soft-pill is not a card block"]);
	expect(
		issues({
			id: "k",
			kind: "callout",
			sceneId: "s1",
			wordIndex: 2,
			text: "x".repeat(61),
		}),
	).toEqual(["callout text is longer than 60 characters"]);
});
