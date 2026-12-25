import { z } from "zod";
import { musicItemSchema } from "@/music/types";

export const editKinds = [
	"captions",
	"hook",
	"emphasis",
	"zoom-punch",
	"transition",
	"sound",
	"music",
	"card",
	"callout",
] as const;
export type EditKind = (typeof editKinds)[number];
export const editTransitions = [
	"hard",
	"dip",
	"push-left",
	"push-right",
	"zoom",
] as const;
/** HyperFrames blocks a card or callout renders as a transparent clip (plan 29 · E6). */
export const cardBlocks = ["hw-title", "yt-prism-title"] as const;
export const calloutBlocks = ["hw-text-cloud", "lt-soft-pill"] as const;
export const overlayBlocks = [...cardBlocks, ...calloutBlocks] as const;
export type OverlayBlock = (typeof overlayBlocks)[number];
/** Longest card or callout text; the blocks set it on one line or in a small bubble. */
export const OVERLAY_TEXT_MAX = 60;
export const captionTreatments = ["karaoke", "sentence", "slam"] as const;
export const editStylePresetIds = [
	"fast-short",
	"story-short",
	"calm-short",
	"custom",
] as const;

/** How a Style's videos are edited (plan 29 · E3); sits beside its pacing. */
export const editStyleSchema = z
	.object({
		preset: z.enum(editStylePresetIds),
		captions: z.enum([...captionTreatments, "none"]),
		/** Emphasis and zoom punches together. */
		emphasisPer10s: z.number().min(0).max(10),
		kinds: z.array(z.enum(editKinds)).max(editKinds.length),
		/** The transition between scenes; cuts inside a scene stay hard. */
		sceneTransition: z.enum(editTransitions),
		soundsPer10s: z.number().min(0).max(10),
		soundGainDb: z.number().min(-40).max(0),
		musicGainDb: z.number().min(-40).max(0),
		/** Longest the picture may stay unchanged. */
		stillLimitSeconds: z.number().min(0.5).max(60),
	})
	.strict();
export type EditStyle = z.infer<typeof editStyleSchema>;

/** The style a plan was made for, kept whole so the plan resolves the same later. */
export const planStyleSchema = z
	.object({
		/** A starter (`fast-short`) or a channel style (`channel:<styleId>`). */
		id: z.string().min(1).max(120),
		name: z.string().min(1).max(200),
		values: editStyleSchema,
	})
	.strict();
export type PlanStyle = z.infer<typeof planStyleSchema>;

/** One word-anchored edit; code later resolves it to timeline elements (plan 29 · E1). */
export const editSchema = z
	.object({
		id: z.string().min(1).max(40),
		kind: z.enum(editKinds),
		sceneId: z.string().min(1).optional(),
		wordIndex: z.number().int().nonnegative().optional(),
		lastWord: z.number().int().nonnegative().optional(),
		/** The shot this edit cuts in front of. */
		cutBefore: z.string().min(1).max(40).optional(),
		text: z.string().min(1).max(300).optional(),
		treatment: z.enum(captionTreatments).optional(),
		transition: z.enum(editTransitions).optional(),
		/** An SFX Kit sound id. */
		sound: z.string().min(1).optional(),
		/** A music bed under the voice, picked from `search_music`. */
		music: musicItemSchema.optional(),
		/** The look of a card or callout; absent, the hand-drawn block. */
		block: z.enum(overlayBlocks).optional(),
		lead: z.boolean().optional(),
		enabled: z.boolean().default(true),
		why: z.string().max(300),
	})
	.strict()
	.superRefine((edit, ctx) => {
		const required: Record<EditKind, (keyof typeof edit)[]> = {
			captions: ["treatment"],
			hook: ["sceneId", "text"],
			emphasis: ["sceneId", "wordIndex"],
			"zoom-punch": ["sceneId", "wordIndex"],
			transition: ["sceneId", "transition"],
			sound: ["sceneId", "sound"],
			music: ["music"],
			card: ["sceneId", "text"],
			callout: ["sceneId", "wordIndex", "text"],
		};
		for (const field of required[edit.kind]) {
			if (edit[field] === undefined) {
				ctx.addIssue({
					code: "custom",
					message: `${edit.kind} needs ${field}`,
					path: [field],
				});
			}
		}
		if (edit.block !== undefined) {
			const fits =
				(edit.kind === "card" &&
					(cardBlocks as readonly string[]).includes(edit.block)) ||
				(edit.kind === "callout" &&
					(calloutBlocks as readonly string[]).includes(edit.block));
			if (!fits)
				ctx.addIssue({
					code: "custom",
					message: `${edit.block} is not a ${edit.kind} block`,
					path: ["block"],
				});
		}
		if (
			(edit.kind === "card" || edit.kind === "callout") &&
			(edit.text?.length ?? 0) > OVERLAY_TEXT_MAX
		)
			ctx.addIssue({
				code: "custom",
				message: `${edit.kind} text is longer than ${OVERLAY_TEXT_MAX} characters`,
				path: ["text"],
			});
	});
export type Edit = z.infer<typeof editSchema>;

/** What a plan has put on the timeline, so a re-apply can remove it first. */
export const appliedEditsSchema = z
	.object({
		trackIds: z.array(z.string()),
		elements: z.array(z.object({ trackId: z.string(), elementId: z.string() })),
		keyframes: z.array(
			z.object({
				trackId: z.string(),
				elementId: z.string(),
				propertyPath: z.string(),
				keyframeId: z.string(),
			}),
		),
		/** The creator's keyframes this pass's transitions removed, to restore on re-apply. */
		replaced: z
			.array(
				z.object({
					trackId: z.string(),
					elementId: z.string(),
					propertyPath: z.string(),
					/** Seconds, clip-local. */
					time: z.number(),
					value: z.number(),
					interpolation: z.string().optional(),
				}),
			)
			.default([]),
	})
	.strict();
export type AppliedEdits = z.infer<typeof appliedEditsSchema>;

export const editPlanSchema = z
	.object({
		version: z.number().int().min(1),
		note: z.string().max(2000).optional(),
		style: planStyleSchema.optional(),
		edits: z.array(editSchema).max(200),
		applied: appliedEditsSchema.optional(),
	})
	.strict()
	.superRefine((plan, ctx) => {
		const seen = new Set<string>();
		plan.edits.forEach((edit, index) => {
			if (seen.has(edit.id))
				ctx.addIssue({
					code: "custom",
					message: `Duplicate edit id “${edit.id}”.`,
					path: ["edits", index, "id"],
				});
			seen.add(edit.id);
		});
	});
export type EditPlan = z.infer<typeof editPlanSchema>;
