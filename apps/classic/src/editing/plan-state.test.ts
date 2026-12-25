import { describe, expect, test } from "bun:test";
import type { Production } from "@/production/contract";
import type { SceneTracks } from "@/timeline/types";
import type { AppliedEdits, EditPlan } from "./contract";
import {
	editRowLabel,
	liveDraft,
	removalOf,
	withEditEnabled,
	withEditPlan,
} from "./plan-state";

const plan = (note: string): EditPlan => ({ version: 1, note, edits: [] });

const clip = (id: string, keyframeIds: string[] = []) => ({
	id,
	animations: {
		bindings: {},
		channels: {
			"scale-x": {
				kind: "scalar",
				keys: keyframeIds.map((key) => ({ id: key })),
			},
		},
	},
});

const tracks = (
	overlay: { id: string; elements: ReturnType<typeof clip>[] }[],
	audio: { id: string; elements: ReturnType<typeof clip>[] }[] = [],
) =>
	({
		overlay,
		main: { id: "main", elements: [clip("scene-1", ["user-key"])] },
		audio,
	}) as unknown as SceneTracks;

const keyframe = (trackId: string, elementId: string, keyframeId: string) => ({
	trackId,
	elementId,
	propertyPath: "transform.scaleX",
	keyframeId,
});

describe("withEditPlan", () => {
	test("withEditPlan replaces only that draft's plan", () => {
		const production = {
			activeVersion: 2,
			jobs: [],
			drafts: [
				{ version: 1, editPlan: plan("old one") },
				{ version: 2, editPlan: plan("before") },
			],
		} as unknown as Production;
		const next = withEditPlan(production, 2, plan("after"));
		expect(next.drafts[0].editPlan?.note).toBe("old one");
		expect(next.drafts[1].editPlan?.note).toBe("after");
		expect(production.drafts[1].editPlan?.note).toBe("before");
	});
});

describe("liveDraft", () => {
	const production = {
		activeVersion: 2,
		jobs: [],
		drafts: [
			{ version: 1, editPlan: plan("one") },
			{ version: 2, editPlan: plan("two") },
			{ version: 3 },
		],
	} as unknown as Production;

	test("liveDraft picks the draft by version from the live production", () => {
		expect(liveDraft(production, 2).editPlan?.note).toBe("two");
	});

	test("liveDraft fails when the draft no longer has a plan", () => {
		expect(() => liveDraft(production, 3)).toThrow(
			"There is no edit plan for this draft.",
		);
		expect(() => liveDraft(production, 9)).toThrow(
			"There is no edit plan for this draft.",
		);
	});
});

describe("removalOf", () => {
	test("removalOf skips clips and keyframes that no longer exist", () => {
		const applied: AppliedEdits = {
			trackIds: ["gone-track"],
			elements: [
				{ trackId: "captions", elementId: "caption-1" },
				{ trackId: "captions", elementId: "deleted-by-user" },
				{ trackId: "gone-track", elementId: "x" },
			],
			keyframes: [
				keyframe("main", "scene-1", "punch-1"),
				keyframe("main", "scene-1", "user-removed"),
				keyframe("main", "gone-clip", "punch-2"),
			],
			replaced: [],
		};
		const removal = removalOf(
			applied,
			tracks([{ id: "captions", elements: [clip("caption-1")] }]),
		);
		expect(removal.elements).toEqual([
			{ trackId: "captions", elementId: "caption-1" },
		]);
		// "punch-1" is not on the clip either: only "user-key" is.
		expect(removal.keyframes).toEqual([]);
		expect(removal.trackIds).toEqual([]);

		const withPunch = tracks([]);
		withPunch.main.elements = [
			clip("scene-1", ["user-key", "punch-1"]),
		] as unknown as SceneTracks["main"]["elements"];
		expect(removalOf(applied, withPunch).keyframes).toEqual([
			keyframe("main", "scene-1", "punch-1"),
		]);
	});

	test("removalOf drops keyframes on clips being deleted", () => {
		const applied: AppliedEdits = {
			trackIds: ["captions"],
			elements: [{ trackId: "captions", elementId: "hook" }],
			keyframes: [keyframe("captions", "hook", "pop-1")],
			replaced: [],
		};
		const removal = removalOf(
			applied,
			tracks([{ id: "captions", elements: [clip("hook", ["pop-1"])] }]),
		);
		expect(removal.elements).toEqual([
			{ trackId: "captions", elementId: "hook" },
		]);
		expect(removal.keyframes).toEqual([]);
		expect(removal.trackIds).toEqual(["captions"]);
	});

	test("removalOf keeps a track that now holds a clip the pass did not create", () => {
		const applied: AppliedEdits = {
			trackIds: ["captions", "sounds"],
			elements: [
				{ trackId: "captions", elementId: "caption-1" },
				{ trackId: "sounds", elementId: "whoosh" },
			],
			keyframes: [],
			replaced: [],
		};
		const removal = removalOf(
			applied,
			tracks(
				[{ id: "captions", elements: [clip("caption-1"), clip("users-own")] }],
				[{ id: "sounds", elements: [clip("whoosh")] }],
			),
		);
		expect(removal.elements).toEqual(applied.elements);
		expect(removal.trackIds).toEqual(["sounds"]);
	});

	test("removalOf follows clips the user moved to another track", () => {
		const applied: AppliedEdits = {
			trackIds: ["captions"],
			elements: [{ trackId: "captions", elementId: "caption-1" }],
			keyframes: [keyframe("main", "scene-1", "punch-1")],
			replaced: [],
		};
		const moved = tracks([
			{ id: "captions", elements: [] },
			{
				id: "elsewhere",
				elements: [clip("caption-1"), clip("scene-1", ["punch-1"])],
			},
		]);
		moved.main.elements = [];
		const removal = removalOf(applied, moved);
		expect(removal.elements).toEqual([
			{ trackId: "elsewhere", elementId: "caption-1" },
		]);
		expect(removal.keyframes).toEqual([
			keyframe("elsewhere", "scene-1", "punch-1"),
		]);
		expect(removal.trackIds).toEqual(["captions"]);
	});

	const replaced = (elementId: string, time: number) => ({
		trackId: "main",
		elementId,
		propertyPath: "opacity",
		time,
		value: time === 0 ? 0 : 1,
		interpolation: "linear",
	});

	test("removalOf returns replaced keyframes to restore", () => {
		const applied: AppliedEdits = {
			trackIds: [],
			elements: [],
			keyframes: [],
			replaced: [replaced("scene-1", 0), replaced("scene-2", 0.5)],
		};
		const moved = tracks([{ id: "elsewhere", elements: [clip("scene-2")] }]);
		expect(removalOf(applied, moved).restore).toEqual([
			replaced("scene-1", 0),
			{ ...replaced("scene-2", 0.5), trackId: "elsewhere" },
		]);
	});

	test("restore skips keyframes on deleted clips", () => {
		const applied: AppliedEdits = {
			trackIds: [],
			elements: [{ trackId: "captions", elementId: "hook" }],
			keyframes: [],
			replaced: [
				replaced("deleted-by-user", 0),
				{ ...replaced("hook", 0), trackId: "captions" },
				replaced("scene-1", 0.5),
			],
		};
		const removal = removalOf(
			applied,
			tracks([{ id: "captions", elements: [clip("hook")] }]),
		);
		expect(removal.restore).toEqual([replaced("scene-1", 0.5)]);
	});
});

test("withEditEnabled changes only that edit's enabled flag", () => {
	const edit = (id: string) =>
		({
			id,
			kind: "sound",
			enabled: true,
			why: "w",
		}) as EditPlan["edits"][number];
	const before: EditPlan = {
		version: 1,
		note: "n",
		edits: [edit("a"), edit("b")],
	};
	const after = withEditEnabled(before, "b", false);
	expect(after).toEqual({
		...before,
		edits: [edit("a"), { ...edit("b"), enabled: false }],
	});
	expect(after.edits[0]).toBe(before.edits[0]);
	expect(before.edits[1].enabled).toBe(true);
});

describe("editRowLabel", () => {
	test("a music row names the track and licence that will be imported", () => {
		const music = {
			id: "track",
			provider: "openverse" as const,
			title: "Calm",
			creator: "A",
			url: "https://example.com/t",
			audioUrl: "https://example.com/t.mp3",
			license: "CC BY",
			licenseUrl: "https://example.com/l",
			attribution: "Calm by A",
		};
		expect(
			editRowLabel(
				{ id: "m", kind: "music", music, enabled: true, why: "bed" },
				"All scenes",
			),
		).toBe("music · Calm (CC BY) · bed");
		expect(
			editRowLabel(
				{
					id: "e",
					kind: "emphasis",
					sceneId: "s1",
					wordIndex: 0,
					enabled: true,
					why: "key word",
				},
				"Intro",
			),
		).toBe("emphasis · Intro · key word");
	});
});
