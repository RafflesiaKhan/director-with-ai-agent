import { z } from "zod";
import { pacingSchema } from "@/brand-guidelines/schema";
import { editStyleSchema } from "@/editing/contract";

export const imageReferenceSchema = z
	.object({
		id: z.string().min(1).max(300),
		type: z.literal("image"),
		url: z
			.string()
			.url()
			.refine(
				(value) => new URL(value).protocol === "https:",
				"Use an HTTPS OpenArt reference",
			),
		label: z.string().min(1).max(200),
	})
	.strict();
export const seriesSelectionSchema = z.object({
	id: z.string().min(1).max(100),
	// 0 is a draft guideline that was never marked ready.
	revision: z.number().int().nonnegative(),
	guidelineSnapshot: z
		.object({
			id: z.string().min(1).max(100),
			revision: z.number().int().nonnegative(),
			channelName: z.string().min(1).max(200),
			brief: z.string().max(12000),
			imageGuidance: z.string().max(12000),
			openartProjectId: z
				.string()
				.regex(/^[\w-]{1,100}$/)
				.optional(),
			voice: z
				.object({
					provider: z.string().max(50).optional(),
					model: z.string().max(100).optional(),
					voiceId: z.string().max(100).optional(),
				})
				.strict()
				.optional(),
			pacing: pacingSchema.optional(),
			editStyles: z
				.array(
					z
						.object({
							id: z.string().min(1).max(100),
							name: z.string().min(1).max(200),
							isDefault: z.boolean(),
							editing: editStyleSchema,
						})
						.strict(),
				)
				.max(20)
				.optional(),
		})
		.strict()
		.optional(),
	references: z.array(imageReferenceSchema).max(14).default([]),
	usedFables: z.array(z.string().max(200)).max(200).default([]),
});
export const popySeries = {
	id: "popy",
	revision: 1,
	name: "Popy the Panda",
	world:
		"Bamboo Valley, a lush green animal community in warm golden light. Popy's bamboo house has a wooden step, round window and warm interior light.",
	characters: [
		{
			name: "Popy",
			role: "Curious, warm, impulsive and loyal. Scratches the back of his head when confused; calls friends mate; likes bamboo honey rolls. Use the creator's linked visual reference for appearance, not an imagined panda design.",
		},
		{
			name: "Mimi",
			role: "Field mouse, practical loyal best friend; carries chili flakes.",
		},
		{ name: "Finn", role: "Red fox, charming lovable schemer." },
		{ name: "Gordo", role: "Brown bear, respected community authority." },
		{ name: "Old Crane", role: "Wise kind elder; offers seed cake." },
		{ name: "Old Tortoise", role: "Slow elder taking morning walks." },
	],
	direction:
		"Adapt fables into warm modern animal adventures. Reuse established characters for their species. Keep returning designs and personalities consistent. Earn the lesson through consequences rather than mid-story moralizing. Close with Popy writing in his journal, a warm audience takeaway and a gentle comedic beat. Narration is a performed warm story with naturally attributed dialogue. Put music/direction cues outside spoken text. Reference images are visual canon; preserve the linked red-panda appearance when supplied. The creator can override runtime and scene count; the original eight-minute/20–25-image recipe is a starting point, not a fixed limit.",
};

export const humanPerspectiveSeries = {
	id: "human-perspective",
	revision: 1,
	name: "HumanPerspective",
	world:
		"Simple, quiet everyday environments with muted sage green, beige, warm grey and light blue tones. Keep backgrounds uncluttered and physically clay-made.",
	characters: [
		{
			name: "Recurring hoodie character",
			role: "Round white clay head, small black dot eyes, tiny simple nose, minimal mouth, chunky simple body and sage-green hoodie. Keep proportions consistent across scenes.",
		},
	],
	direction:
		"Create calm, empathetic, psychologically informed visual stories in real 3D claymation. Use visible clay grain, fingerprints, rounded handmade forms and soft even studio lighting. Use medium shots and close-ups with clean space for captions. No flat 2D illustration, anime, photorealistic humans, neon colours, busy backgrounds, crowds or readable text in generated images.",
};
