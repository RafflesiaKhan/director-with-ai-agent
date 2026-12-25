import { z } from "zod";
import { editPlanSchema } from "../editing/contract";
import { seriesSelectionSchema } from "./series";

const id = z.string().min(1);
const label = z.string().min(1);
const positiveInt = z.number().int().min(1);
const positiveSeconds = z.number().positive();

export const timingSourceSchema = z.enum(["estimated", "measured", "aligned"]);
export type TimingSource = z.infer<typeof timingSourceSchema>;

export const sceneStatusSchema = z.enum([
	"planned",
	"placed",
	"generating",
	"needs-review",
	"accepted",
	"failed",
]);
export type SceneStatus = z.infer<typeof sceneStatusSchema>;

export const staleReasonSchema = z.enum(["narration", "visual", "timing"]);
export type StaleReason = z.infer<typeof staleReasonSchema>;

export const narrationSegmentSchema = z.object({
	id,
	text: z.string(),
	// "narrator" or a character name
	speaker: label,
});
export type NarrationSegment = z.infer<typeof narrationSegmentSchema>;

export const promptVersionSchema = z.object({
	id,
	text: z.string(),
	guidance: z.string().max(12000).optional(),
	provider: label,
	model: label,
	createdAt: z.string().datetime(),
	referenceIds: z.array(z.string()).max(14).optional(),
});
export type PromptVersion = z.infer<typeof promptVersionSchema>;

export const geminiPerformanceSchema = z
	.object({
		provider: z.literal("gemini"),
		model: z.enum(["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]),
		voice: z.string().min(1).max(150),
		style: z.string().trim().max(2000),
		script: z.string().trim().min(1).max(6000),
	})
	.strict();
// ElevenLabs v3/v4 read [audio tags] as delivery directions; the voice is chosen when generating.
export const elevenLabsPerformanceSchema = z
	.object({
		provider: z.literal("elevenlabs"),
		model: z.string().regex(/^eleven_v[34][a-z0-9_]*$/),
		script: z.string().trim().min(1).max(6000),
	})
	.strict();
// A plain union becomes JSON Schema anyOf, which strict tool calling accepts (oneOf is rejected).
export const speechPerformanceSchema = z.union([
	geminiPerformanceSchema,
	elevenLabsPerformanceSchema,
]);
export type SpeechPerformance = z.infer<typeof speechPerformanceSchema>;

export const voiceProviderSchema = z.enum([
	"voice-studio",
	"gemini",
	"elevenlabs",
]);
export type VoiceProvider = z.infer<typeof voiceProviderSchema>;
/** When each spoken word starts and ends, in seconds from the start of its audio. */
export const wordTimingSchema = z
	.object({
		word: z.string().min(1).max(200),
		start: z.number().nonnegative(),
		end: z.number().nonnegative(),
	})
	.strict();
export type WordTiming = z.infer<typeof wordTimingSchema>;
export const wordTimingsSchema = z.array(wordTimingSchema).max(5000);

export const shotKinds = ["new-image", "variant", "crop", "card"] as const;
/** A generated shot picture; `reference` is its OpenArt upload when a variant builds on it. */
export const shotImageSchema = z
	.object({
		assetId: z.string().min(1).max(200),
		historyId: z.string().min(1).max(200),
		model: z.string().min(1).max(100),
		credits: z.number().nonnegative().optional(),
		reference: z
			.object({
				id: z.string().min(1).max(300),
				type: z.literal("image"),
				url: z.string().url(),
				label: z.string().min(1).max(200),
			})
			.strict()
			.optional(),
	})
	.strict();
export type ShotImage = z.infer<typeof shotImageSchema>;
/** One visual between two cuts, tied to a span of the scene's narration words (plan 28). */
export const shotSchema = z
	.object({
		id: z.string().min(1).max(40),
		kind: z.enum(shotKinds),
		firstWord: z.number().int().nonnegative(),
		lastWord: z.number().int().nonnegative(),
		text: z.string().min(1).max(2000),
		visual: z.string().max(2000),
		sourceShotId: z.string().min(1).max(40).optional(),
		cardText: z.string().min(1).max(300).optional(),
		image: shotImageSchema.optional(),
		/** The timeline clip this shot was placed as. */
		elementId: z.string().min(1).max(200).optional(),
	})
	.strict();
export type Shot = z.infer<typeof shotSchema>;

export const sceneVoiceoverSchema = z.object({
	assetId: id,
	elementId: id,
	seconds: positiveSeconds,
	text: z.string().min(1).max(4096),
	segmentIds: z.array(id).min(1),
	provider: voiceProviderSchema,
	performance: speechPerformanceSchema.optional(),
	engine: label,
	voice: label,
	words: wordTimingsSchema.optional(),
});
export type SceneVoiceover = z.infer<typeof sceneVoiceoverSchema>;

export const storySceneSchema = z
	.object({
		id,
		name: z.string().max(100).optional(),
		revision: positiveInt,
		narrationSegmentIds: z.array(id),
		visual: z.string(),
		setting: z.string(),
		characters: z.array(label).default([]),
		media: z.enum(["still", "motion-clip", "stock", "upload", "html-graphic"]),
		motion: z.string(),
		estimatedSeconds: positiveSeconds,
		measuredSeconds: positiveSeconds.optional(),
		timingSource: timingSourceSchema,
		prompts: z.array(promptVersionSchema).default([]),
		candidateAssetIds: z.array(id).default([]),
		acceptedAssetId: id.optional(),
		voiceover: sceneVoiceoverSchema.optional(),
		shots: z.array(shotSchema).max(80).optional(),
		shotsApproved: z.boolean().optional(),
		speechPerformance: speechPerformanceSchema.optional(),
		elementId: id.optional(),
		status: sceneStatusSchema,
		stale: z.array(staleReasonSchema).default([]),
	})
	.refine(
		(scene) =>
			scene.timingSource === "estimated" || scene.measuredSeconds !== undefined,
		{
			message: 'measuredSeconds is required unless timingSource is "estimated"',
			path: ["measuredSeconds"],
		},
	);
export type StoryScene = z.infer<typeof storySceneSchema>;

export const briefSchema = z.object({
	topic: z.string(),
	audience: z.string(),
	intent: z.string(),
	targetSeconds: positiveSeconds,
	language: label,
	ratio: label,
	audioMode: z.enum(["narrator", "dialogue", "both", "none"]),
});
export type Brief = z.infer<typeof briefSchema>;

export const productionDraftSchema = z.object({
	version: positiveInt,
	brief: briefSchema,
	arc: z.string(),
	narration: z.array(narrationSegmentSchema),
	scenes: z.array(storySceneSchema),
	notes: z.string(),
	// Revision 0 is a draft guideline that was never marked ready.
	seriesRef: z
		.object({ id, revision: z.number().int().nonnegative() })
		.optional(),
	editPlan: editPlanSchema.optional(),
});
export type ProductionDraft = z.infer<typeof productionDraftSchema>;

/** A library style chosen for this video only (plan 33); the channel guideline is unchanged. */
export const videoStyleSchema = z
	.object({
		source: z.string().min(1).max(60),
		slug: z.string().min(1).max(100),
		version: z.string().min(1).max(64),
		name: z.string().min(1).max(200),
		visualPromptFragments: z.array(z.string().max(200)).max(12),
		negativeConstraints: z.array(z.string().max(200)).max(10),
	})
	.strict();
export type VideoStyle = z.infer<typeof videoStyleSchema>;

export const productionSchema = z.object({
	series: seriesSelectionSchema.optional(),
	videoStyle: videoStyleSchema.optional(),
	drafts: z.array(productionDraftSchema),
	activeVersion: positiveInt,
	// Tightened to GenerationJob in a later task.
	jobs: z.array(z.unknown()).default([]),
	narration: z
		.object({
			textHash: z.string(),
			chunks: z.array(
				z.object({
					segmentIds: z.array(id),
					assetId: id,
					elementId: id.optional(),
					seconds: positiveSeconds,
				}),
			),
		})
		.optional(),
});
export type Production = z.infer<typeof productionSchema>;
