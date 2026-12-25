import { expect, test } from "bun:test";
import type { ProductionDraft, Shot } from "./contract";
import { planShotRun, shotPrompt, withShotImage } from "./shot-run";

const shot = (
	id: number,
	kind: Shot["kind"],
	extra: Partial<Shot> = {},
): Shot => ({
	id: `shot-${id}`,
	kind,
	firstWord: id,
	lastWord: id,
	text: `word${id}`,
	visual: `visual ${id}`,
	...extra,
});
const image = { assetId: "a", historyId: "h", model: "gpt-image-2-5-flare" };
function draft(): ProductionDraft {
	return {
		version: 1,
		narration: [],
		scenes: [
			{
				id: "s1",
				narrationSegmentIds: [],
				setting: "Pella palace",
				shotsApproved: true,
				shots: [
					shot(1, "new-image", { image }),
					shot(2, "variant", { sourceShotId: "shot-1" }),
					shot(3, "crop", { sourceShotId: "shot-1" }),
					shot(4, "new-image"),
					shot(5, "card", { cardText: "Age 20" }),
				],
			},
			{
				id: "s2",
				setting: "Persia",
				shotsApproved: false,
				shots: [shot(1, "new-image")],
			},
			{ id: "s3", setting: "Egypt" },
		],
	} as unknown as ProductionDraft;
}

test("a run covers approved scenes only, new images before variants, skipping finished shots", () => {
	const run = planShotRun(draft());
	expect(run.jobs.map((job) => [job.sceneId, job.shotId, job.kind])).toEqual([
		["s1", "shot-4", "new-image"],
		["s1", "shot-2", "variant"],
	]);
	expect(run).toMatchObject({
		newImages: 1,
		variants: 1,
		free: 2,
		done: 1,
		waiting: 1,
	});
});

test("a variant whose source has no image yet waits for it in the same run", () => {
	const d = draft();
	d.scenes[0].shots = [
		shot(1, "new-image"),
		shot(2, "variant", { sourceShotId: "shot-1" }),
	];
	expect(planShotRun(d).jobs.map((job) => job.shotId)).toEqual([
		"shot-1",
		"shot-2",
	]);
});

test("prompts: new images describe the scene; variants keep the source picture", () => {
	const d = draft();
	const s1 = d.scenes[0];
	const shots = s1.shots ?? [];
	expect(shotPrompt(s1, shots[3], "Storybook style.")).toBe(
		"visual 4\n\nSetting: Pella palace.\n\nNo words, labels, dates or captions in the picture; text belongs on cards and captions.\n\nStorybook style.",
	);
	expect(shotPrompt(s1, shots[1], "Storybook style.")).toBe(
		"Keep the reference picture exactly: same characters, drawing style, colours, setting and composition. Change only this: visual 2\n\nNo words, labels, dates or captions in the picture; text belongs on cards and captions.\n\nStorybook style.",
	);
});

test("a generated image is saved on its shot without touching anything else", () => {
	const production = { activeVersion: 1, drafts: [draft()] } as never;
	const next = withShotImage(production, 1, "s1", "shot-4", {
		...image,
		assetId: "new",
	});
	expect(next.drafts[0].scenes[0].shots?.[3].image?.assetId).toBe("new");
	expect(next.drafts[0].scenes[0].shotsApproved).toBe(true);
	expect(() =>
		withShotImage(production, 1, "s1", "shot-1", {
			...image,
			assetId: "other",
		}),
	).toThrow("already has an image");
	// Saving the same image again (a retried save) is harmless.
	expect(() =>
		withShotImage(production, 1, "s1", "shot-1", image),
	).not.toThrow();
});
