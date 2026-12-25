import { expect, test } from "bun:test";
import { PACING_PRESETS } from "@/brand-guidelines/schema";
import {
	approveShotList,
	buildShotList,
	editShot,
	saveShotList,
	shotDurations,
	shotPaceReport,
} from "./shots";
import { saveDraftVersion } from "./project-draft";
import type { Production } from "./contract";

const narration =
	"At twenty, Alexander inherited a kingdom. By thirty, his army had crossed much of the known world.";

const input = (
	text: string,
	kind: "new-image" | "variant" | "crop" | "card" = "new-image",
	extra: { sourceShot?: number; cardText?: string } = {},
) => ({
	kind,
	text,
	visual: `Visual for ${text}`,
	sourceShot: extra.sourceShot ?? null,
	cardText: extra.cardText ?? null,
});

test("shots cover the narration in order, and get word positions and ids", () => {
	const shots = buildShotList(narration, [
		input("At twenty, Alexander inherited a kingdom."),
		input("By thirty, his army", "variant", { sourceShot: 1 }),
		input("had crossed much of the known world.", "card", {
			cardText: "336 → 326 BCE",
		}),
	]);
	expect(
		shots.map(({ id, kind, firstWord, lastWord, sourceShotId, cardText }) => [
			id,
			kind,
			firstWord,
			lastWord,
			sourceShotId ?? null,
			cardText ?? null,
		]),
	).toEqual([
		["shot-1", "new-image", 0, 5, null, null],
		["shot-2", "variant", 6, 9, "shot-1", null],
		["shot-3", "card", 10, 16, null, "336 → 326 BCE"],
	]);
});

test("a shot with words beyond the narration is told how the narration ends", () => {
	expect(() =>
		buildShotList(narration, [
			input("At twenty, Alexander inherited a kingdom."),
			input("By thirty, his army had crossed much of the known world."),
			input("A legend", "card", { cardText: "Legend" }),
		]),
	).toThrow('The narration ends with "crossed much of the known world."');
});

test("missing, repeated or reworded narration is refused with the place it went wrong", () => {
	expect(() =>
		buildShotList(narration, [
			input("At twenty, Alexander inherited a kingdom."),
		]),
	).toThrow("does not reach the end");
	expect(() =>
		buildShotList(narration, [
			input("At twenty, Alexander inherited the kingdom."),
			input("By thirty, his army had crossed much of the known world."),
		]),
	).toThrow('Shot 1 should continue with "a"');
	expect(() =>
		buildShotList(narration, [
			input("At twenty, Alexander"),
			input("At twenty, Alexander inherited a kingdom."),
			input("By thirty, his army had crossed much of the known world."),
		]),
	).toThrow("Shot 2");
});

test("capitals and punctuation may differ, the words may not", () => {
	expect(
		buildShotList(narration, [
			input("at twenty alexander inherited a kingdom"),
			input("By thirty, his army had crossed much of the known world."),
		]),
	).toHaveLength(2);
});

test("variants and crops need an earlier picture to start from; cards need text", () => {
	expect(() =>
		buildShotList(narration, [
			input("At twenty, Alexander inherited a kingdom.", "crop", {
				sourceShot: 1,
			}),
			input("By thirty, his army had crossed much of the known world."),
		]),
	).toThrow("earlier");
	expect(() =>
		buildShotList(narration, [
			input("At twenty, Alexander inherited a kingdom."),
			input("By thirty, his army had crossed much of the known world.", "card"),
		]),
	).toThrow("card text");
	expect(() =>
		buildShotList(narration, [
			input("At twenty, Alexander inherited a kingdom.", "card", {
				cardText: "Age 20",
			}),
			input(
				"By thirty, his army had crossed much of the known world.",
				"crop",
				{
					sourceShot: 1,
				},
			),
		]),
	).toThrow("picture");
});

test("durations come from word timings when present, otherwise from the scene estimate", () => {
	const shots = buildShotList(narration, [
		input("At twenty, Alexander inherited a kingdom."),
		input("By thirty, his army had crossed much of the known world."),
	]);
	expect(shotDurations(shots, { estimatedSeconds: 17, wordCount: 17 })).toEqual(
		[6, 11],
	);
	const words = narration.split(" ").map((word, index) => ({
		word,
		start: index * 0.5,
		end: index * 0.5 + 0.4,
	}));
	expect(
		shotDurations(shots, { estimatedSeconds: 17, wordCount: 17, words }),
	).toEqual([3, 5.4]);
});

test("the pace report names shots outside the style's shot length", () => {
	expect(
		shotPaceReport([2.5, 9, 1], PACING_PRESETS["fast-cut"].pacing),
	).toEqual([
		{ shot: 2, seconds: 9, problem: "too long" },
		{ shot: 3, seconds: 1, problem: "too short" },
	]);
	expect(shotPaceReport([9], undefined)).toEqual([]);
});

function production(): Production {
	return saveDraftVersion(undefined, {
		expectedVersion: null,
		brief: {
			topic: "Alexander",
			audience: "Adults",
			intent: "Story",
			targetSeconds: 17,
			language: "English",
			ratio: "16:9",
			audioMode: "narrator",
		},
		arc: "Rise",
		notes: "",
		scenes: [
			{
				id: null,
				name: "Opening",
				narration,
				speaker: "Narrator",
				visual: "Young king",
				setting: "Pella",
				characters: ["Alexander"],
				media: "still",
				motion: "Slow zoom",
				seconds: 17,
			},
		],
	});
}

test("saving a shot list stores it on the scene and asks for a fresh approval", () => {
	const p = production(),
		sceneId = p.drafts[0].scenes[0].id;
	const saved = saveShotList(p, 1, sceneId, [
		input("At twenty, Alexander inherited a kingdom."),
		input("By thirty, his army had crossed much of the known world."),
	]);
	const scene = saved.drafts[0].scenes[0];
	expect(scene.shots?.map((shot) => shot.id)).toEqual(["shot-1", "shot-2"]);
	expect(scene.shotsApproved).toBe(false);
	expect(p.drafts[0].scenes[0].shots).toBeUndefined();
	expect(() => saveShotList(p, 2, sceneId, [])).toThrow("version");
});

test("the creator can edit a shot's visual or card text, then approve the list", () => {
	const p = production(),
		sceneId = p.drafts[0].scenes[0].id;
	const saved = saveShotList(p, 1, sceneId, [
		input("At twenty, Alexander inherited a kingdom."),
		input("By thirty, his army had crossed much of the known world.", "card", {
			cardText: "Age 30",
		}),
	]);
	const approved = approveShotList(saved, 1, sceneId);
	expect(approved.drafts[0].scenes[0].shotsApproved).toBe(true);
	const edited = editShot(approved, 1, sceneId, "shot-2", {
		cardText: "By age 30",
	});
	expect(edited.drafts[0].scenes[0].shots?.[1].cardText).toBe("By age 30");
	expect(edited.drafts[0].scenes[0].shotsApproved).toBe(false);
	expect(() =>
		editShot(approved, 1, sceneId, "shot-1", { cardText: "Not a card" }),
	).toThrow("not a card");
	expect(() =>
		editShot(approved, 1, sceneId, "shot-9", { visual: "x" }),
	).toThrow("shot-9");
});
