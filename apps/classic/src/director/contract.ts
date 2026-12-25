import { z } from "zod";
import { editorTargetSchema } from "./editor-tool-contract";

export const directorBrandSchema = z.object({
	channel: z.string().trim().max(100),
	series: z.string().trim().max(100),
	notes: z.string().trim().max(4000),
});
export type DirectorBrand = z.infer<typeof directorBrandSchema>;

const label = z.string().max(200);
const clipSchema = z.object({
	storySceneId: z.string().max(100).optional(),
	id: label,
	name: label,
	type: label,
	track: label,
	start: z.number().nonnegative(),
	end: z.number().nonnegative(),
	selected: z.boolean(),
	text: z.string().max(300).optional(),
});

export const directorRequestSchema = z.object({
	bridge: editorTargetSchema.optional(),
	role: z.enum(["director", "editor"]).default("director"),
	/** The open project, for the usage ledger's per-project costs. */
	projectId: z.string().max(100).optional(),
	provider: z.enum(["openai", "anthropic", "xai", "kimi"]),
	model: label,
	question: z.string().trim().min(1).max(2000),
	history: z
		.array(
			z.object({
				question: z.string().max(2000),
				answer: z.string().max(4000),
			}),
		)
		.max(6),
	brand: directorBrandSchema,
	project: z.object({
		name: label,
		scene: label,
		playhead: z.number().nonnegative(),
		duration: z.number().nonnegative(),
		clipCount: z.number().int().nonnegative(),
		clips: z.array(clipSchema).max(60),
		assetCount: z.number().int().nonnegative(),
		assets: z.array(z.object({ name: label, type: label })).max(30),
	}),
});

export const directorUsageSchema = z.object({
	input_tokens: z.number().int().nonnegative(),
	output_tokens: z.number().int().nonnegative(),
});
export const directorToolCallSchema = z.object({
	source: z.literal("live-editor").optional(),
	id: z.string().min(1).max(200),
	name: z.string().min(1).max(100),
	status: z.enum(["completed", "failed"]),
});
export type DirectorToolCall = z.infer<typeof directorToolCallSchema>;

export const directorReplySchema = z.object({
	toolCalls: z.array(directorToolCallSchema).max(12).optional(),
	usage: directorUsageSchema.optional(),
	answer: z.string().trim().min(1).max(10000),
	clipIds: z.array(label),
});
export type DirectorReply = z.infer<typeof directorReplySchema>;
export type DirectorProject = z.infer<typeof directorRequestSchema>["project"];
