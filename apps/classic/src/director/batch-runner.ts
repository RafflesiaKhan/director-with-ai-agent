import { z } from "zod";
import { voiceProviderSchema } from "@/production/contract";
export const outputPlanSchema = z.object({
	id: z.string(),
	sceneId: z.string(),
	name: z.string(),
	kind: z.enum(["image", "voice"]),
	provider: z.string(),
	mode: z.enum(["skip", "reuse", "generate"]),
	key: z.string(),
	fingerprint: z.string(),
	credits: z.number().nonnegative(),
	quoteId: z.string().optional(),
	retry: z.boolean().optional(),
	voice: z
		.object({
			provider: voiceProviderSchema,
			engine: z.string(),
			voice: z.string(),
		})
		.optional(),
});
export type OutputPlan = z.infer<typeof outputPlanSchema>;
export const batchSchema = z.object({
	id: z.string().uuid(),
	projectId: z.string(),
	classicSceneId: z.string(),
	version: z.number().int().positive(),
	status: z.enum(["review", "running", "stopped", "complete"]),
	blocked: z.array(z.string()).max(80).default([]),
	blockedSceneIds: z.array(z.string()).max(40).default([]),
	createdAt: z.number(),
	settings: z
		.object({
			kind: z.enum(["image", "voice", "both"]),
			provider: voiceProviderSchema,
			engine: z.string(),
			voice: z.string(),
			model: z.enum(["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"]),
			actor: z.string(),
			style: z.string().max(1000),
			scope: z.enum(["all", "selected"]),
			selected: z.array(z.string()).max(40),
		})
		.optional(),
	items: z
		.array(
			z.object({
				plan: outputPlanSchema,
				status: z.enum(["queued", "running", "done", "skipped", "failed"]),
				message: z.string(),
			}),
		)
		.max(80),
});
export type GenerationBatch = z.infer<typeof batchSchema>;
export async function runGenerationBatch(
	batch: GenerationBatch,
	host: {
		save: (batch: GenerationBatch) => void | Promise<void>;
		assertCurrent: () => void;
		execute: (
			plan: OutputPlan,
			progress: (message: string) => void | Promise<void>,
		) => Promise<void>;
	},
	signal: AbortSignal,
) {
	const current = structuredClone(batch);
	const save = () => host.save(structuredClone(current));
	current.status = "running";
	await save();
	try {
		for (let index = 0; index < current.items.length; index++) {
			signal.throwIfAborted();
			host.assertCurrent();
			const item = current.items[index];
			if (item.status === "done" || item.status === "skipped") continue;
			if (item.plan.mode === "skip") {
				item.status = "skipped";
				item.message = "Existing result preserved";
				await save();
				continue;
			}
			item.status = "running";
			item.message = "Starting…";
			await save();
			try {
				await host.execute(item.plan, async (message) => {
					item.message = message;
					await save();
				});
				item.status = "done";
				item.message = "Generated and placed";
			} catch (cause) {
				item.status = "failed";
				item.message = cause instanceof Error ? cause.message : "Output failed";
			}
			await save();
			signal.throwIfAborted();
		}
		current.status = "complete";
	} catch {
		current.status = "stopped";
	} finally {
		await save();
	}
	return current;
}

export function restoreGenerationBatch(
	raw: string,
	scope: { projectId: string; classicSceneId: string; version: number },
) {
	const batch = batchSchema.parse(JSON.parse(raw));
	if (
		batch.projectId !== scope.projectId ||
		batch.classicSceneId !== scope.classicSceneId ||
		batch.version !== scope.version
	)
		throw new Error("Batch history belongs to a different project or draft.");
	return batch.status === "running"
		? { ...batch, status: "stopped" as const }
		: batch;
}

export function reviewedImageQuote(previous: OutputPlan, fresh: OutputPlan) {
	if (
		previous.kind !== "image" ||
		fresh.kind !== "image" ||
		previous.id !== fresh.id ||
		previous.fingerprint !== fresh.fingerprint
	)
		throw new Error("The reviewed illustration source changed.");
	if (fresh.credits > previous.credits)
		throw new Error(
			"The image price increased. Review its new price before submitting.",
		);
	return fresh;
}

export function batchOutputKind(
	batch: GenerationBatch,
): "image" | "voice" | "both" {
	if (batch.settings) return batch.settings.kind;
	const kinds = new Set(batch.items.map((item) => item.plan.kind));
	return kinds.size === 1 ? [...kinds][0] : "both";
}
