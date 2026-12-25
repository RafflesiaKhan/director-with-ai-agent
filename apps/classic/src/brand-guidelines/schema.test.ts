import { expect, test } from "bun:test";
import {
	compileGuideline,
	guidelineSchema,
	imagePromptGuidance,
	PACING_PRESETS,
	pacingSchema,
	projectReferences,
} from "./schema";
import { humanPerspectiveGuideline } from "./seeds";

test("guideline requires identity and at least one style but keeps sections optional", () => {
	expect(
		guidelineSchema.parse(humanPerspectiveGuideline).identity.channelName,
	).toBe("HumanPerspective");
	expect(() =>
		guidelineSchema.parse({ ...humanPerspectiveGuideline, styles: [] }),
	).toThrow();
});

test("compiled brief and image guidance carry the selected style and character lock", () => {
	const brief = compileGuideline(humanPerspectiveGuideline);
	const prompt = imagePromptGuidance(humanPerspectiveGuideline);
	expect(brief).toContain("HumanPerspective");
	expect(brief).toContain("round white clay head");
	expect(prompt).toContain("real 3D claymation");
	expect(prompt).toContain("flat 2D illustration");
});

test("reference images carry a role and projects get character sheets first", () => {
	const ref = (id: string, role?: string) => ({
		id,
		url: `https://cdn.openart.ai/${id}.png`,
		label: id,
		...(role ? { role } : {}),
	});
	const guideline = guidelineSchema.parse({
		...humanPerspectiveGuideline,
		visualIdentity: {
			...humanPerspectiveGuideline.visualIdentity,
			referenceImages: [
				ref("style"),
				ref("palette", "palette"),
				{
					...ref("sheet", "character-sheet"),
					character: "Alexander",
					note: "helmet and cape",
				},
			],
		},
	});
	expect(guideline.visualIdentity?.referenceImages[0].role).toBe(
		"style-sample",
	);
	expect(projectReferences(guideline).map((item) => item.label)).toEqual([
		"Character sheet: Alexander (sheet)",
		"Style sample (style)",
		"Colour palette (palette)",
	]);
	expect(projectReferences(guideline)[0]).toEqual({
		id: "sheet",
		type: "image",
		url: "https://cdn.openart.ai/sheet.png",
		label: "Character sheet: Alexander (sheet)",
	});
	expect(imagePromptGuidance(guideline)).toContain(
		"@sheet (Character sheet: Alexander (sheet)): draw this character exactly as shown, helmet and cape; @style (Style sample (style)): copy its drawing style",
	);
	expect(() =>
		guidelineSchema.parse({
			...humanPerspectiveGuideline,
			visualIdentity: {
				...humanPerspectiveGuideline.visualIdentity,
				referenceImages: [{ ...ref("x"), url: "http://example.com/x.png" }],
			},
		}),
	).toThrow();
});

test("brief builders tolerate partial form sections", () => {
	const partial = {
		...humanPerspectiveGuideline,
		visualIdentity: { palette: ["#F7F3EA"] },
		narration: { narratorPersona: "Calm" },
	} as unknown as Parameters<typeof compileGuideline>[0];
	expect(compileGuideline(partial)).toContain("Character lock: none specified");
	expect(imagePromptGuidance(partial)).toContain("Negative constraints");
});

test("the three pacing presets are valid and differ in pace", () => {
	for (const preset of Object.values(PACING_PRESETS))
		expect(pacingSchema.parse(preset.pacing)).toEqual(preset.pacing);
	expect(PACING_PRESETS["fast-cut"].pacing).toMatchObject({
		shotSeconds: { min: 2, max: 3 },
		shotMotion: "none",
		cut: "hard",
		captions: "none",
	});
	expect(PACING_PRESETS["captioned-explainer"].pacing).toMatchObject({
		shotSeconds: { min: 3, max: 5 },
		captions: "karaoke",
	});
	expect(PACING_PRESETS["calm-storybook"].pacing).toMatchObject({
		shotSeconds: { min: 25, max: 35 },
		cut: "soft",
		captions: "sentence",
	});
});

test("pacing needs a shot mix that adds up to 100% and a sensible shot length", () => {
	const pacing = PACING_PRESETS["fast-cut"].pacing;
	expect(() =>
		pacingSchema.parse({
			...pacing,
			shotMix: { newImages: 50, variants: 30, crops: 0, cards: 30 },
		}),
	).toThrow("100");
	expect(() =>
		pacingSchema.parse({ ...pacing, shotSeconds: { min: 5, max: 3 } }),
	).toThrow();
});

test("styles without pacing still load, and the brief states the active style's pacing", () => {
	expect(
		guidelineSchema.parse(humanPerspectiveGuideline).styles[0].pacing,
	).toBeUndefined();
	const paced = {
		...humanPerspectiveGuideline,
		styles: humanPerspectiveGuideline.styles.map((style, index) =>
			index === 0
				? { ...style, pacing: PACING_PRESETS["captioned-explainer"].pacing }
				: style,
		),
	};
	expect(compileGuideline(paced)).toContain(
		"Pacing (Captioned explainer): a new visual every 3–5 s (60% new images, 20% variants, 20% crops, 0% cards); motion inside a shot: slow zoom; cuts: hard; captions: karaoke.",
	);
	expect(compileGuideline(humanPerspectiveGuideline)).not.toContain("Pacing");
});
