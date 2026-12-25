import { draftInputSchema } from "@/production/project-draft";
import { expect, test } from "bun:test";
import {
	selectSeries,
	readSeries,
	saveScenePrompt,
	imagePlacement,
	linkedImage,
} from "./illustration-plan";
import {
	imageJobKey,
	promptReferences,
	referenceMentions,
} from "./scene-generation";
import {
	productionDraftSchema,
	productionSchema,
	promptVersionSchema,
} from "@/production/contract";
import {
	activeDraft,
	saveDraftVersion,
	placedDraft,
	type DraftInput,
} from "@/production/project-draft";
const input: DraftInput = {
	expectedVersion: null,
	brief: {
		topic: "Sharing",
		audience: "children",
		intent: "story",
		targetSeconds: 4,
		language: "English",
		ratio: "16:9",
		audioMode: "narrator",
	},
	arc: "Share",
	notes: "Estimated",
	scenes: [
		{
			id: null,
			name: "Sharing",
			narration: "Popy shared an apple.",
			speaker: "narrator",
			visual: "Popy offers an apple.",
			setting: "Forest",
			characters: ["Popy"],
			media: "still",
			motion: "zoom",
			seconds: 4,
		},
	],
};
test("series can be selected before a draft and its reference links survive draft conversion", () => {
	const selected = selectSeries(undefined);
	expect(activeDraft(selected)).toBeUndefined();
	expect(readSeries(selected).series?.characters[0].name).toBe("Popy");
	const production = saveDraftVersion(selected, input);
	expect(activeDraft(production)?.seriesRef).toEqual({
		id: "popy",
		revision: 1,
	});
	expect(production.series?.references).toEqual([]);
});

test("legacy saved series IDs still load and a selected guideline pins its revision", () => {
	const legacy = selectSeries(undefined, "human-perspective");
	expect(readSeries(legacy).series?.name).toBe("HumanPerspective");
	const switched = selectSeries(legacy, "popy");
	expect(switched.series?.id).toBe("popy");
	expect(switched.series?.revision).toBe(1);
});
test("a selected workspace snapshot drives the brief and separable image guidance", () => {
	const selected = selectSeries(undefined, "stickman-test", {
		id: "stickman-test",
		revision: 3,
		channelName: "Stickman Test",
		brief: "Audience: patient learners",
		imageGuidance: "Use minimal line art. Negative constraints: photorealism.",
	});
	expect(readSeries(selected).series).toMatchObject({
		name: "Stickman Test",
		revision: 3,
		brief: "Audience: patient learners",
	});
	const production = saveDraftVersion(selected, input),
		scene = activeDraft(production)?.scenes[0];
	if (!scene) throw new Error("missing");
	const next = saveScenePrompt(production, {
		version: 1,
		sceneId: scene.id,
		text: "Creator direction",
		model: "nano-banana-pro",
	});
	expect(activeDraft(next)?.scenes[0].prompts[0]).toMatchObject({
		text: "Creator direction",
		guidance: "Use minimal line art. Negative constraints: photorealism.",
	});
});
test("saved prompts bind to actual scene/version/references without generating media", () => {
	const selected = selectSeries(undefined);
	if (!selected.series) throw new Error("missing");
	selected.series.references = [
		{
			id: "ref",
			type: "image",
			url: "https://cdn.openart.ai/ref.png",
			label: "Popy",
		},
	];
	const original = saveDraftVersion(selected, input),
		scene = activeDraft(original)?.scenes[0];
	if (!scene) throw new Error("missing");
	const next = saveScenePrompt(original, {
		version: 1,
		sceneId: scene.id,
		text: "Popy shares an apple. Soft animated style.",
		model: "nano-banana-pro",
	});
	expect(activeDraft(next)?.scenes[0].prompts[0].referenceIds).toEqual(["ref"]);
	expect(activeDraft(original)?.scenes[0].prompts).toEqual([]);
	expect(() =>
		saveScenePrompt(next, {
			version: 2,
			sceneId: scene.id,
			text: "Prompt",
			model: "nano-banana-pro",
		}),
	).toThrow("version");
});
test("image placement refuses unplaced scenes, missing prompts, repeated acceptance and stale versions", () => {
	let production = saveDraftVersion(selectSeries(undefined), input);
	const scene = activeDraft(production)?.scenes[0];
	if (!scene) throw new Error("missing");
	production = saveScenePrompt(production, {
		version: 1,
		sceneId: scene.id,
		text: "Prompt",
		model: "nano-banana-pro",
	});
	const prompt = activeDraft(production)?.scenes[0].prompts[0];
	if (!prompt) throw new Error("missing");
	const args = {
		version: 1,
		sceneId: scene.id,
		mediaId: "media",
		promptId: prompt.id,
	};
	expect(() => imagePlacement(production, args)).toThrow("placeholder");
	production = placedDraft(production, 1, [
		{ storySceneId: scene.id, elementId: "clip" },
	]);
	expect(imagePlacement(production, args).scene.elementId).toBe("clip");
	expect(() =>
		imagePlacement(production, { ...args, promptId: "invented" }),
	).toThrow("prompt");
	const accepted = linkedImage(production, scene.id, "media", "image-clip");
	expect(activeDraft(accepted)?.scenes[0]).toMatchObject({
		acceptedAssetId: "media",
		elementId: "image-clip",
		status: "accepted",
	});
	expect(() => imagePlacement(accepted, args)).toThrow("existing images");
});

test("selecting a guideline adopts its references but keeps a project's own choice", () => {
	const sheet = {
		id: "sheet",
		type: "image" as const,
		url: "https://cdn.openart.ai/sheet.png",
		label: "Sheet",
	};
	const chosen = { ...sheet, id: "chosen", label: "Chosen" };
	const fresh = selectSeries(undefined, "popy", undefined, [sheet]);
	expect(fresh.series?.references).toEqual([sheet]);
	const withChoice = {
		...fresh,
		series: fresh.series && { ...fresh.series, references: [chosen] },
	};
	expect(
		selectSeries(withChoice, "popy", undefined, [sheet]).series?.references,
	).toEqual([chosen]);
	expect(
		selectSeries(withChoice, "human-perspective", undefined, [sheet]).series
			?.references,
	).toEqual([sheet]);
});

test("image job keys keep the single-reference form and list several in order", () => {
	const scope = {
		projectId: "p",
		classicSceneId: "c",
		version: 1,
		sceneId: "s",
	};
	const scene = {
		id: "s",
		prompts: [{ id: "prompt", referenceIds: ["a", "b"] }],
	} as unknown as Parameters<typeof imageJobKey>[1];
	const draft = { version: 1, brief: { ratio: "16:9" as const } };
	expect(imageJobKey(scope, scene, draft, ["a"])).toBe(
		"opencut-image:v1:p:c:s:prompt:1:16:9:a",
	);
	expect(imageJobKey(scope, scene, draft, ["a", "b"])).toEndWith(":a+b");
	expect(
		promptReferences(scene, [{ id: "b" }, { id: "x" }, { id: "a" }]),
	).toEqual([{ id: "b" }, { id: "a" }]);
});

test("references are mentioned by @id unless the prompt or guidance already names them", () => {
	const references = [
		{ id: "a1", label: "Character sheet: Alexander (a.png)" },
		{ id: "b2", label: "Style sample (b.png)" },
	];
	expect(referenceMentions({ text: "Alexander rides out." }, references)).toBe(
		"Reference images: @a1 (Character sheet: Alexander (a.png)); @b2 (Style sample (b.png)).",
	);
	expect(
		referenceMentions(
			{ text: "@a1 rides out.", guidance: "@b2 (Style sample): copy" },
			references,
		),
	).toBeUndefined();
	expect(referenceMentions({ text: "Popy" }, [references[0]])).toBeUndefined();
});

test("a draft guideline (revision 0) can be selected for a project", () => {
	const production = selectSeries(undefined, "stickman", {
		id: "stickman",
		revision: 0,
		channelName: "Stickman",
		brief: "brief",
		imageGuidance: "guidance",
		openartProjectId: "p1",
	});
	expect(() => productionSchema.parse(production)).not.toThrow();
	expect(production.series?.guidelineSnapshot?.openartProjectId).toBe("p1");
});

test("prompts keep up to 14 references and drafts accept a draft guideline", () => {
	expect(() =>
		promptVersionSchema.parse({
			id: "p",
			text: "t",
			provider: "openart",
			model: "nano-banana-pro",
			createdAt: new Date().toISOString(),
			referenceIds: Array.from({ length: 14 }, (_, i) => `r${i}`),
		}),
	).not.toThrow();
	expect(
		productionDraftSchema.shape.seriesRef.safeParse({ id: "x", revision: 0 })
			.success,
	).toBe(true);
});

test("drafts hold up to 40 scenes", () => {
	const scene = (index: number) => ({
		id: null,
		name: `Scene ${index}`,
		narration: "One sentence.",
		speaker: "Narrator",
		visual: "A picture.",
		setting: "Desert",
		characters: [],
		media: "still",
		motion: "slow push-in",
		seconds: 20,
	});
	const shape = draftInputSchema.shape.scenes;
	expect(
		shape.safeParse(Array.from({ length: 40 }, (_, i) => scene(i))).success,
	).toBe(true);
	expect(
		shape.safeParse(Array.from({ length: 41 }, (_, i) => scene(i))).success,
	).toBe(false);
});
