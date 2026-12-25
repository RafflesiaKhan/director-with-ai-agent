import { z } from "zod";
import { imageReferenceSchema } from "@/production/series";
import { imageModelIds } from "./image-models";
import { recordUsage } from "@/usage/ledger";

type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>;
type Quote = {
	model: string;
	mode: "image2image" | "text2image";
	expires: number;
	key: string;
	params: Record<string, unknown>;
	projectId?: string;
	credits: number;
	submission?: Promise<unknown>;
};
export type ImageJobState = { quotes: Map<string, Quote>; jobs: Set<string> };
export const newImageJobState = (): ImageJobState => ({
	quotes: new Map(),
	jobs: new Set(),
});
export const openArtProjectId = z.string().regex(/^[\w-]{1,100}$/);
const quoteSchema = z
	.object({
		action: z.literal("image_quote"),
		key: z.string().min(1).max(300),
		prompt: z.string().min(1).max(6000),
		ratio: z.enum(["16:9", "9:16", "1:1"]),
		references: z.array(imageReferenceSchema).max(14),
		projectId: openArtProjectId.optional(),
		// Scene illustrations keep Nano Banana Pro; shot runs choose a model.
		model: z.enum(imageModelIds).optional(),
	})
	.strict()
	.refine((input) => input.model || input.references.length > 0, {
		message: "Scene illustrations need at least one reference.",
	});
const LEGACY_MODEL = "nano-banana-pro";
export function mcpData(result: unknown): unknown {
	const data = z
		.object({
			isError: z.boolean().optional(),
			structuredContent: z.unknown().optional(),
			content: z
				.array(z.object({ type: z.string(), text: z.string().optional() }))
				.optional(),
		})
		.parse(result);
	if (data.isError) throw new Error("OpenArt could not complete this request.");
	if (data.structuredContent) return data.structuredContent;
	return JSON.parse(
		data.content
			?.filter((item) => item.type === "text")
			.map((item) => item.text ?? "")
			.join("") ?? "null",
	);
}
export async function imageJobAction(
	raw: unknown,
	state: ImageJobState,
	call: Call,
): Promise<unknown> {
	const action = z.object({ action: z.string() }).parse(raw).action;
	if (action === "image_projects") {
		const data = z
			.object({
				items: z.array(
					z
						.object({
							id: openArtProjectId,
							name: z.string(),
							isDefault: z.boolean().optional(),
							canGenerate: z.boolean().optional(),
						})
						.passthrough(),
				),
			})
			.passthrough()
			.parse(await call("openart_project_list", { limit: 100 }));
		return {
			projects: data.items
				.filter((item) => item.canGenerate !== false)
				.map(({ id, name, isDefault }) => ({
					id,
					name,
					isDefault: Boolean(isDefault),
				})),
		};
	}
	if (action === "image_references") {
		const { projectId } = z
			.object({ projectId: openArtProjectId.optional() })
			.passthrough()
			.parse(raw);
		const result = await call("openart_upload_list", {
			mediaType: "image",
			limit: 20,
			...(projectId ? { projectId } : {}),
		});
		const data = z
			.object({
				items: z.array(
					z.object({ visualReference: imageReferenceSchema.passthrough() }),
				),
			})
			.parse(result);
		return {
			references: data.items.map(
				({ visualReference: { id, type, url, label } }) => ({
					id,
					type,
					url,
					label,
				}),
			),
		};
	}
	if (action === "image_quote") {
		const input = quoteSchema.parse(raw);
		for (const [id, quote] of state.quotes)
			if (quote.expires < Date.now() && !quote.submission)
				state.quotes.delete(id);
		// Submitted quotes stay to keep replays idempotent, but only open ones count.
		if (
			[...state.quotes.values()].filter((quote) => !quote.submission).length >=
			32
		)
			throw new Error("Image quote limit reached for this session.");
		const model = input.model ?? LEGACY_MODEL;
		const mode =
			input.references.length > 0
				? ("image2image" as const)
				: ("text2image" as const);
		// Check that the selected model/mode still exposes the required fields.
		const form = z
			.object({
				jsonSchema: z.object({ properties: z.record(z.string(), z.unknown()) }),
			})
			.parse(await call("openart_model_form_get", { model, mode }));
		const fields = form.jsonSchema.properties;
		if (!fields.prompt || (mode === "image2image" && !fields.visualReferences))
			throw new Error(
				`OpenArt's ${mode === "image2image" ? "reference-image" : "image"} form changed for ${model}: it lacks the needed fields; no generation was submitted.`,
			);
		const ratios = z
			.object({ enum: z.array(z.unknown()) })
			.safeParse(fields.aspectRatio);
		const params: Record<string, unknown> = input.model
			? {
					// Only fields this model's form offers; it keeps its own defaults for the rest.
					prompt: input.prompt,
					...(fields.imageCount ? { imageCount: 1 } : {}),
					...(fields.aspectRatio &&
					(!ratios.success || ratios.data.enum.includes(input.ratio))
						? { aspectRatio: input.ratio }
						: {}),
					...(fields.autoEnhancePrompt ? { autoEnhancePrompt: false } : {}),
					...(mode === "image2image"
						? { visualReferences: input.references }
						: {}),
				}
			: {
					prompt: input.prompt,
					imageCount: 1,
					aspectRatio: input.ratio,
					resolution: "1K",
					autoEnhancePrompt: false,
					visualReferences: input.references,
				};
		const prices = z
			.object({
				items: z.array(
					z.object({
						model: z.string(),
						mode: z.string(),
						quantity: z.number(),
						totalCredits: z.number().nonnegative(),
						affordable: z.boolean().optional(),
					}),
				),
			})
			.parse(await call("openart_model_cost", { model, mode, params }));
		const price = prices.items.find(
			(item) =>
				item.model === model && item.mode === mode && item.quantity === 1,
		);
		if (!price || price.affordable === false)
			throw new Error(
				"OpenArt could not quote an affordable single-image job.",
			);
		const existing = [...state.quotes].find(
			([, quote]) =>
				quote.key === input.key &&
				quote.model === model &&
				JSON.stringify(quote.params) === JSON.stringify(params) &&
				quote.projectId === input.projectId &&
				(quote.submission || quote.expires > Date.now()),
		);
		if (existing)
			return {
				quoteId: existing[0],
				key: input.key,
				credits: existing[1].credits,
				model,
				count: 1,
			};

		const quoteId = crypto.randomUUID();
		state.quotes.set(quoteId, {
			model,
			mode,
			expires: Date.now() + 600_000,
			key: input.key,
			params,
			projectId: input.projectId,
			credits: price.totalCredits,
		});
		return {
			quoteId,
			key: input.key,
			credits: price.totalCredits,
			model,
			count: 1,
		};
	}
	if (action === "image_start") {
		const { quoteId } = z
			.object({ action: z.literal("image_start"), quoteId: z.string().uuid() })
			.strict()
			.parse(raw);
		const quote = state.quotes.get(quoteId);
		if (!quote)
			throw new Error(
				"This quote is unavailable. Inspect OpenArt history before submitting another image.",
			);
		if (quote.submission) return quote.submission;
		if (quote.expires < Date.now())
			throw new Error("Image quote expired; get a new quote.");
		// Keep rejected promises too: an uncertain provider submission must never be repeated.
		quote.submission = (async () => {
			const data = z
				.object({ historyId: z.string().min(1), status: z.string() })
				.passthrough()
				.parse(
					await call("openart_generate_image", {
						model: quote.model,
						mode: quote.mode,
						params: quote.params,
						...(quote.projectId ? { projectId: quote.projectId } : {}),
					}),
				);
			state.jobs.add(data.historyId);
			// OpenArt bills the quoted credits once the job is accepted.
			await recordUsage({
				provider: "openart",
				model: quote.model,
				job: "image",
				units: { images: 1, credits: quote.credits },
			});
			return { historyId: data.historyId, status: data.status, key: quote.key };
		})();
		return quote.submission;
	}
	if (action === "image_check") {
		const { historyId } = z
			.object({
				action: z.literal("image_check"),
				historyId: z.string().min(1).max(200),
			})
			.strict()
			.parse(raw);
		if (!state.jobs.has(historyId))
			throw new Error(
				"This session does not own that image job. Reconnect recovery needs OpenArt history inspection; no new image was submitted.",
			);
		const data = z
			.object({
				historyId: z.string(),
				status: z.enum([
					"PENDING",
					"RUNNING",
					"COMPLETED",
					"FAILED",
					"CANCELLED",
				]),
				pollAfterSeconds: z.number().optional(),
				resources: z
					.array(
						z.object({
							id: z.string(),
							mediaType: z.string(),
							url: z.string(),
						}),
					)
					.optional(),
				error: z.string().optional(),
				warning: z.string().optional(),
			})
			.parse(await call("openart_creation_get", { historyId }));
		if (data.historyId !== historyId)
			throw new Error("OpenArt returned a different job identity.");
		const image =
			data.status === "COMPLETED" && !data.warning
				? data.resources?.find((item) => item.mediaType === "image" && item.url)
				: undefined;
		if (data.status === "COMPLETED" && !image && !data.warning)
			throw new Error(
				"OpenArt completed without an image resource. Inspect its history; no replacement job was submitted.",
			);
		if (image) {
			const url = new URL(image.url);
			if (url.protocol !== "https:")
				throw new Error("OpenArt returned an unsupported image URL.");
		}
		return {
			historyId,
			status: data.status,
			pollAfterSeconds: Math.max(3, data.pollAfterSeconds ?? 5),
			...(image ? { imageUrl: image.url, resourceId: image.id } : {}),
			...(data.error || data.warning
				? { error: data.error ?? data.warning }
				: {}),
		};
	}
	throw new Error("Unknown image action.");
}
