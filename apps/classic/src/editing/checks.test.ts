import { describe, expect, test } from "bun:test";
import { checkResolved } from "./checks";
import type { Edit } from "./contract";
import { FAST_SHORT_DEFAULTS } from "./defaults";
import type {
	EditContext,
	ResolvedEdits,
	ResolvedSound,
	ResolvedText,
} from "./resolve";

const scene = (
	id: string,
	start: number,
	end: number,
	shotStarts: number[] = [],
) => ({
	id,
	name: id === "s1" ? "Intro" : "Middle",
	clip: { trackId: "t1", elementId: `clip-${id}`, start, end },
	shots: shotStarts.map((shotStart, index) => ({
		shotId: `shot-${index}`,
		trackId: "t1",
		elementId: `shot-${id}-${index}`,
		start: shotStart,
		end: end,
	})),
});

const ctx = (scenes = [scene("s1", 0, 3, [1.5])]): EditContext => ({
	scenes,
	baseScale: () => 1,
	soundSeconds: () => 1,
});

const edit = (fields: Partial<Edit> & Pick<Edit, "id" | "kind">): Edit => ({
	enabled: true,
	why: "test",
	...fields,
});

const sound = (editId: string, start: number): ResolvedSound => ({
	editId,
	soundId: "pop",
	start,
	gainDb: -18,
});

const text = (
	editId: string,
	role: ResolvedText["role"],
	start: number,
	duration: number,
	value = editId,
): ResolvedText => ({
	editId,
	role,
	text: value,
	start,
	duration,
	style: {},
	popIn: false,
});

const resolved = (
	parts: Partial<ResolvedEdits>,
	edits: Edit[],
): ResolvedEdits => ({
	texts: [],
	keyframes: [],
	transitions: [],
	sounds: [],
	music: [],
	overlays: [],
	statuses: edits.map((item) => ({ editId: item.id, ok: true })),
	warnings: [],
	...parts,
});

const check = (parts: Partial<ResolvedEdits>, edits: Edit[], context = ctx()) =>
	checkResolved({
		resolved: resolved(parts, edits),
		edits,
		context,
		defaults: FAST_SHORT_DEFAULTS,
	});

const statusOf = (out: ResolvedEdits, id: string) =>
	out.statuses.find((status) => status.editId === id);

describe("checkResolved", () => {
	test("a sound closer than the minimum gap fails with its reason", () => {
		const edits = [
			edit({ id: "a", kind: "sound", sceneId: "s1", sound: "pop" }),
			edit({ id: "b", kind: "sound", sceneId: "s1", sound: "pop" }),
		];
		const out = check({ sounds: [sound("a", 1), sound("b", 1.1)] }, edits);
		expect(out.sounds.map((item) => item.editId)).toEqual(["a"]);
		expect(statusOf(out, "b")).toEqual({
			editId: "b",
			ok: false,
			reason: "Too close to another sound (0.10 s apart).",
		});
		expect(statusOf(out, "a")?.ok).toBe(true);
	});

	test("the gap is measured from the previous kept sound", () => {
		const edits = ["a", "b", "c"].map((id) =>
			edit({ id, kind: "sound", sceneId: "s1", sound: "pop" }),
		);
		const out = check(
			{ sounds: [sound("a", 1), sound("b", 1.2), sound("c", 1.3)] },
			edits,
		);
		expect(out.sounds.map((item) => item.editId)).toEqual(["a", "c"]);
	});

	test("a third emphasis on consecutive words fails", () => {
		const edits = [3, 4, 5].map((wordIndex) =>
			edit({ id: `e${wordIndex}`, kind: "emphasis", sceneId: "s1", wordIndex }),
		);
		const out = check(
			{
				texts: edits.map((item, index) =>
					text(item.id, "emphasis", index * 2, 0.5),
				),
			},
			edits,
		);
		expect(statusOf(out, "e5")).toEqual({
			editId: "e5",
			ok: false,
			reason: "A third emphasis on consecutive words.",
		});
		expect(out.texts.map((item) => item.editId)).toEqual(["e3", "e4"]);
	});

	test("a third word-anchored sound on consecutive words fails", () => {
		const edits = [1, 2, 3].map((wordIndex) =>
			edit({
				id: `s${wordIndex}`,
				kind: "sound",
				sceneId: "s1",
				wordIndex,
				sound: "pop",
			}),
		);
		const out = check(
			{ sounds: edits.map((item, index) => sound(item.id, index)) },
			edits,
		);
		expect(statusOf(out, "s3")?.reason).toBe(
			"A third sound on consecutive words.",
		);
	});

	test("a sound failed by the run rule is not the gap baseline", () => {
		const edits = [3, 4, 5, 9].map((wordIndex) =>
			edit({
				id: `s${wordIndex}`,
				kind: "sound",
				sceneId: "s1",
				wordIndex,
				sound: "pop",
			}),
		);
		// s5 is the third in a row; without it s9 is 0.4 s after s4.
		const out = check(
			{
				sounds: [
					sound("s3", 1),
					sound("s4", 1.3),
					sound("s5", 1.6),
					sound("s9", 1.7),
				],
			},
			edits,
		);
		expect(statusOf(out, "s5")?.reason).toBe(
			"A third sound on consecutive words.",
		);
		expect(statusOf(out, "s9")?.ok).toBe(true);
		expect(out.sounds.map((item) => item.editId)).toEqual(["s3", "s4", "s9"]);
	});

	test("a second captions edit fails", () => {
		const edits = [
			edit({ id: "c1", kind: "captions", treatment: "slam" }),
			edit({ id: "c2", kind: "captions", treatment: "karaoke" }),
		];
		const out = check(
			{ texts: [text("c1", "caption", 0, 1), text("c2", "caption", 0, 1)] },
			edits,
		);
		expect(statusOf(out, "c2")).toEqual({
			editId: "c2",
			ok: false,
			reason: "Only one captions edit per plan.",
		});
		expect(out.texts.map((item) => item.editId)).toEqual(["c1"]);
	});

	test("a second music edit fails", () => {
		const item = {
			id: "m1",
			provider: "openverse" as const,
			title: "Calm",
			creator: "Someone",
			url: "https://example.com/m1",
			audioUrl: "https://example.com/m1.mp3",
			license: "CC0",
			licenseUrl: "https://example.com/cc0",
			attribution: "Calm by Someone",
		};
		const edits = [
			edit({ id: "m1", kind: "music", music: item }),
			edit({ id: "m2", kind: "music", music: item }),
		];
		const entry = (editId: string) => ({
			editId,
			item,
			start: 0,
			duration: 3,
			gainDb: -20,
		});
		const out = check({ music: [entry("m1"), entry("m2")] }, edits);
		expect(statusOf(out, "m2")).toEqual({
			editId: "m2",
			ok: false,
			reason: "Only one music edit per plan.",
		});
		expect(out.music.map((item) => item.editId)).toEqual(["m1"]);
	});

	test("different kinds or gaps in the word indices do not count", () => {
		const edits = [
			edit({ id: "e1", kind: "emphasis", sceneId: "s1", wordIndex: 1 }),
			edit({ id: "z2", kind: "zoom-punch", sceneId: "s1", wordIndex: 2 }),
			edit({ id: "e3", kind: "emphasis", sceneId: "s1", wordIndex: 3 }),
			edit({ id: "e5", kind: "emphasis", sceneId: "s1", wordIndex: 5 }),
		];
		const out = check({}, edits);
		expect(out.statuses.every((status) => status.ok)).toBe(true);
	});

	test("overlapping hook and emphasis texts fail the later one", () => {
		const edits = [
			edit({ id: "h", kind: "hook", sceneId: "s1", text: "Wait" }),
			edit({ id: "e", kind: "emphasis", sceneId: "s1", wordIndex: 1 }),
		];
		const out = check(
			{
				texts: [
					text("h", "hook", 0, 1.8, "Wait"),
					text("e", "emphasis", 1, 0.5),
				],
			},
			edits,
		);
		expect(out.texts.map((item) => item.editId)).toEqual(["h"]);
		expect(statusOf(out, "e")).toEqual({
			editId: "e",
			ok: false,
			reason: "Overlaps “Wait”.",
		});
	});

	test("a callout overlapping an emphasis word fails, and counts as change", () => {
		const edits = [
			edit({ id: "e", kind: "emphasis", sceneId: "s1", wordIndex: 1 }),
			edit({
				id: "k",
				kind: "callout",
				sceneId: "s1",
				wordIndex: 1,
				text: "You",
			}),
			edit({ id: "c", kind: "card", sceneId: "s1", text: "Why?" }),
		];
		const overlay = (
			editId: string,
			kind: "card" | "callout",
			start: number,
		) => ({
			editId,
			kind,
			block: "hw-title" as const,
			text: editId,
			start,
			duration: 0.5,
		});
		const out = check(
			{
				texts: [text("e", "emphasis", 1, 0.5)],
				overlays: [overlay("k", "callout", 1.2), overlay("c", "card", 2)],
			},
			edits,
			ctx([scene("s1", 0, 3.5)]),
		);
		expect(statusOf(out, "k")).toEqual({
			editId: "k",
			ok: false,
			reason: "Overlaps “e”.",
		});
		expect(out.overlays.map((item) => item.editId)).toEqual(["c"]);
		// Changes at 1 (emphasis) and 2 (card) keep every gap within 1.5 s.
		expect(out.warnings).toEqual([]);
	});

	test("a failed edit loses all its outputs", () => {
		const edits = [
			edit({ id: "a", kind: "sound", sceneId: "s1", sound: "pop" }),
			edit({ id: "b", kind: "sound", sceneId: "s1", sound: "pop" }),
		];
		const out = check(
			{
				sounds: [sound("a", 1), sound("b", 1.1)],
				keyframes: [
					{
						editId: "b",
						trackId: "t1",
						elementId: "clip-s1",
						propertyPath: "transform.scaleX",
						localSeconds: 1,
						value: 1.1,
					},
				],
			},
			edits,
		);
		expect(out.keyframes).toEqual([]);
	});

	test("warns when nothing changes for longer than the still limit", () => {
		const out = check({}, [], ctx([scene("s1", 0, 12.4)]));
		expect(out.warnings).toEqual([
			"Nothing changes for 12.4 s from 0:00.0 in “Intro”.",
		]);
	});

	test("text starts and zoom punches count as changes", () => {
		const edits = [
			edit({ id: "z", kind: "zoom-punch", sceneId: "s1", wordIndex: 1 }),
		];
		const out = check(
			{
				texts: [text("t", "caption", 1.4, 0.5)],
				keyframes: [
					{
						editId: "z",
						trackId: "t1",
						elementId: "clip-s1",
						propertyPath: "transform.scaleX",
						localSeconds: 2.5,
						value: 1.12,
					},
				],
			},
			edits,
			ctx([scene("s1", 0, 4)]),
		);
		expect(out.warnings).toEqual([]);
	});

	test("the gap is reported with its clock time", () => {
		const out = check(
			{},
			[],
			ctx([scene("s1", 0, 10, [10 - 1]), scene("s2", 10, 22.4)]),
		);
		expect(out.warnings).toContain(
			"Nothing changes for 12.4 s from 0:10.0 in “Middle”.",
		);
	});

	test("warns when sounds are busier than the limit", () => {
		const edits = [1, 2, 3].map((n) =>
			edit({ id: `s${n}`, kind: "sound", sceneId: "s1", sound: "pop" }),
		);
		const out = check(
			{ sounds: edits.map((item, index) => sound(item.id, index)) },
			edits,
			ctx([scene("s1", 0, 3, [1.5])]),
		);
		expect(out.warnings).toEqual([
			"3 sounds in 3.0 s is busier than one per 1.5 s.",
		]);
	});

	test("a clean plan passes with no warnings", () => {
		const edits = [
			edit({ id: "a", kind: "sound", sceneId: "s1", sound: "pop" }),
		];
		const out = check(
			{ sounds: [sound("a", 1)], texts: [text("t", "caption", 0.5, 1)] },
			edits,
		);
		expect(out.warnings).toEqual([]);
		expect(out.statuses).toEqual([{ editId: "a", ok: true }]);
	});
});
