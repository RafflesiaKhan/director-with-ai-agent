import { z } from "zod";
import { directorModels } from "@/director/models";

/**
 * Usage and cost (plan 27 · U1–U3). One ledger line per paid provider call, priced from a
 * dated table. Shared by the server recorder, the browser recorder and the Usage page.
 */

export const usageProviders = {
	openai: "OpenAI",
	anthropic: "Anthropic",
	xai: "xAI (Grok)",
	kimi: "Kimi (Moonshot AI)",
	deepseek: "DeepSeek",
	gemini: "Google Gemini",
	elevenlabs: "ElevenLabs",
	openart: "OpenArt",
} as const;
export type UsageProvider = keyof typeof usageProviders;
const providerIds = Object.keys(usageProviders) as [
	UsageProvider,
	...UsageProvider[],
];

export const usageJobs = [
	"chat",
	"editor",
	"style-judge",
	"style-library",
	"hyperframes",
	"image",
	"voice",
] as const;

export const usageEntryInputSchema = z
	.object({
		provider: z.enum(providerIds),
		model: z.string().trim().min(1).max(120),
		job: z.enum(usageJobs),
		units: z
			.object({
				input: z.number().int().nonnegative().optional(),
				/** Part of `input` read from Anthropic's prompt cache, priced at 0.1× the input rate. */
				cacheRead: z.number().int().nonnegative().optional(),
				/** Part of `input` written to Anthropic's 5-minute prompt cache, priced at 1.25×. */
				cacheWrite: z.number().int().nonnegative().optional(),
				output: z.number().int().nonnegative().optional(),
				/** Text and thinking tokens from an image or speech model, priced below its media output. */
				textOutput: z.number().int().nonnegative().optional(),
				characters: z.number().int().nonnegative().optional(),
				images: z.number().int().nonnegative().optional(),
				credits: z.number().nonnegative().optional(),
			})
			.strict(),
		projectId: z.string().max(100).optional(),
	})
	.strict();
export type UsageEntryInput = z.infer<typeof usageEntryInputSchema>;
export type UsageEntry = UsageEntryInput & {
	at: string;
	/** USD from the dated price table; null when the call has no price there. */
	costUsd: number | null;
};

/** The date the prices below (and the Director's model prices) were checked. */
export const PRICES_CHECKED = "2026-11-10";

/** The date the image and voice prices below were checked. */
export const MEDIA_PRICES_CHECKED = "2026-12-07";

/** USD per 1M tokens (output = image or audio), or per 1,000 characters; `from` starts a new rate. */
type MediaPrice =
	| { from?: string; input: number; output: number; textOutput?: number }
	| { from?: string; perThousandCharacters: number };

const openAiImage = [{ input: 5, output: 30 }];
const geminiTts = (output: number) => [
	{ input: 0.5, output },
	{ from: "2027-01-01", input: 1, output: output * 2 },
];
const elevenLabs = (perThousandCharacters: number) => [
	{ perThousandCharacters },
];

// Standard rates from developers.openai.com/api/docs/pricing,
// aistudio.google.com/docs/pricing and elevenlabs.io/pricing/api. OpenAI image inputs
// cost $8 per 1M (text $5); all input is priced at the text rate. OpenArt bills credits.
const mediaPrices: Record<string, MediaPrice[]> = {
	"openai/gpt-image-2.5-flare": openAiImage,
	"openai/gpt-image-2.5-sunburst": openAiImage,
	"openai/gpt-image-2": openAiImage,
	"gemini/gemini-3.1-flash-image": [{ input: 0.5, output: 60, textOutput: 3 }],
	"gemini/gemini-nano-banana-2.1": [
		{ input: 1.5, output: 30, textOutput: 7.5 },
	],
	"gemini/gemini-3.1-flash-lite-image": [
		{ input: 0.25, output: 30, textOutput: 1.5 },
	],
	"gemini/gemini-3-pro-image": [{ input: 2, output: 120, textOutput: 12 }],
	"gemini/gemini-2.5-flash-image": [
		{ input: 0.3, output: 30, textOutput: 2.5 },
	],
	"gemini/gemini-3.8-flash-tts": geminiTts(9),
	"gemini/gemini-3.8-flash-lite-tts": geminiTts(6),
	"elevenlabs/eleven_v4": elevenLabs(0.08),
	"elevenlabs/eleven_v3": elevenLabs(0.08),
	"elevenlabs/eleven_multilingual_v2": elevenLabs(0.08),
	"elevenlabs/eleven_v4_turbo": elevenLabs(0.04),
	"elevenlabs/eleven_flash_v2_5": elevenLabs(0.04),
	"elevenlabs/eleven_turbo_v2_5": elevenLabs(0.04),
};

/** USD for token counts at a model's per-1M prices; cached input at Anthropic's cache rates. */
export function tokenCostUsd(
	price: { input: number; output: number; textOutput?: number },
	units: Pick<
		UsageEntryInput["units"],
		"input" | "cacheRead" | "cacheWrite" | "output" | "textOutput"
	>,
): number {
	const { input = 0, cacheRead = 0, cacheWrite = 0 } = units;
	return (
		((input - cacheRead - cacheWrite + cacheRead * 0.1 + cacheWrite * 1.25) *
			price.input +
			(units.output ?? 0) * price.output +
			(units.textOutput ?? 0) * (price.textOutput || price.output)) /
		1_000_000
	);
}

/** USD for one call, or null when the table has no price for its model and units. */
export function priceUsage(
	entry: UsageEntryInput,
	at = new Date(),
): number | null {
	const { input, output, characters } = entry.units;
	const day = at.toISOString().slice(0, 10);
	const media = mediaPrices[`${entry.provider}/${entry.model}`]?.findLast(
		(price) => !price.from || price.from <= day,
	);
	if (media && "perThousandCharacters" in media)
		return characters === undefined
			? null
			: (characters * media.perThousandCharacters) / 1000;
	const model =
		media ??
		directorModels.find(
			({ id, provider }) => id === entry.model && provider === entry.provider,
		);
	if (!model || (input === undefined && output === undefined)) return null;
	return tokenCostUsd(model, entry.units);
}

/**
 * Token counts from a provider reply: Responses API, Anthropic Messages, chat completions,
 * or Gemini Interactions (image or audio output apart from text and thinking).
 */
export function replyTokens(reply: unknown): {
	input: number;
	output: number;
	textOutput?: number;
	cacheRead?: number;
	cacheWrite?: number;
} | null {
	const usage = (reply as { usage?: Record<string, unknown> } | null)?.usage;
	if (!usage || typeof usage !== "object") return null;
	const n = (key: string) =>
		typeof usage[key] === "number" ? (usage[key] as number) : 0;
	if ("total_input_tokens" in usage) {
		const byModality = Array.isArray(usage.output_tokens_by_modality)
			? (usage.output_tokens_by_modality as {
					modality?: string;
					tokens?: number;
				}[])
			: [];
		// Without a breakdown, all output is counted as media (the higher rate).
		const media = byModality.length
			? byModality
					.filter(
						({ modality }) => modality === "image" || modality === "audio",
					)
					.reduce((sum, { tokens }) => sum + (tokens ?? 0), 0)
			: n("total_output_tokens");
		return {
			input: n("total_input_tokens"),
			output: media,
			textOutput: n("total_output_tokens") - media + n("total_thought_tokens"),
		};
	}
	if ("prompt_tokens" in usage)
		return { input: n("prompt_tokens"), output: n("completion_tokens") };
	if (!("input_tokens" in usage)) return null;
	const cacheRead = n("cache_read_input_tokens");
	const cacheWrite = n("cache_creation_input_tokens");
	return {
		input: n("input_tokens") + cacheWrite + cacheRead,
		...(cacheRead ? { cacheRead } : {}),
		...(cacheWrite ? { cacheWrite } : {}),
		output: n("output_tokens"),
	};
}

export const budgetSchema = z
	.object({
		/** Monthly total in USD across priced calls; 0 means no budget. */
		monthlyUsd: z.number().nonnegative().max(1_000_000),
		/** Optional monthly caps; OpenArt's is in credits, the rest in USD. */
		providers: z.partialRecord(
			z.enum(providerIds),
			z.number().nonnegative().max(10_000_000),
		),
	})
	.strict();
export type Budget = z.infer<typeof budgetSchema>;
export const emptyBudget: Budget = { monthlyUsd: 0, providers: {} };

export type Warning = {
	scope: "total" | UsageProvider;
	share: number;
	level: "near" | "over";
};

type Units = UsageEntryInput["units"];
type Totals = { cost: number; unpriced: number; calls: number; units: Units };
const add = (map: Map<string, Totals>, key: string, entry: UsageEntry) => {
	const totals = map.get(key) ?? { cost: 0, unpriced: 0, calls: 0, units: {} };
	totals.calls += 1;
	if (entry.costUsd === null) totals.unpriced += 1;
	else totals.cost += entry.costUsd;
	for (const [unit, value] of Object.entries(entry.units) as [
		keyof Units,
		number,
	][])
		totals.units[unit] = (totals.units[unit] ?? 0) + value;
	map.set(key, totals);
};

/** Totals for one month of ledger entries, and the budget warnings (80% near, 100% over). */
export function summarizeUsage(entries: UsageEntry[], budget: Budget) {
	const byProvider = new Map<string, Totals>();
	const byModel = new Map<string, Totals>();
	const byJob = new Map<string, Totals>();
	const byProject = new Map<string, Totals>();
	const byDay = new Map<string, Totals>();
	const credits = new Map<string, number>();
	let cost = 0;
	for (const entry of entries) {
		if (entry.costUsd !== null) cost += entry.costUsd;
		add(byProvider, entry.provider, entry);
		add(byModel, `${entry.provider}/${entry.model}`, entry);
		add(byJob, entry.job, entry);
		add(byProject, entry.projectId ?? "", entry);
		add(byDay, entry.at.slice(0, 10), entry);
		if (entry.units.credits)
			credits.set(
				entry.provider,
				(credits.get(entry.provider) ?? 0) + entry.units.credits,
			);
	}
	const warnings: Warning[] = [];
	const check = (scope: Warning["scope"], spent: number, limit?: number) => {
		if (!limit) return;
		const share = spent / limit;
		if (share >= 0.8)
			warnings.push({ scope, share, level: share >= 1 ? "over" : "near" });
	};
	check("total", cost, budget.monthlyUsd);
	for (const [provider, limit] of Object.entries(budget.providers) as [
		UsageProvider,
		number,
	][])
		check(
			provider,
			provider === "openart"
				? (credits.get(provider) ?? 0)
				: (byProvider.get(provider)?.cost ?? 0),
			limit,
		);
	const list = (map: Map<string, Totals>) =>
		[...map].map(([key, totals]) => ({ key, ...totals }));
	return {
		cost,
		calls: entries.length,
		byProvider: list(byProvider).map((row) => ({
			...row,
			credits: credits.get(row.key) ?? 0,
		})),
		byModel: list(byModel).sort((a, b) => b.cost - a.cost),
		byJob: list(byJob),
		byProject: list(byProject).sort((a, b) => b.cost - a.cost),
		byDay: list(byDay).sort((a, b) => a.key.localeCompare(b.key)),
		warnings,
	};
}
export type UsageSummary = ReturnType<typeof summarizeUsage>;

export const monthKey = (date = new Date()) => date.toISOString().slice(0, 7);

export type UsagePeriod = "week" | "month" | "year";

/**
 * The UTC date range of the week (Monday first), month or year holding `anchor`, and its
 * chart buckets: days for a week or month, months for a year. `to` is exclusive.
 */
export function periodRange(period: UsagePeriod, anchor: string) {
	const day = new Date(`${anchor}T00:00:00Z`);
	const year = day.getUTCFullYear();
	const month = day.getUTCMonth();
	const start =
		period === "year"
			? new Date(Date.UTC(year, 0, 1))
			: period === "month"
				? new Date(Date.UTC(year, month, 1))
				: new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * 86_400_000);
	const end =
		period === "year"
			? new Date(Date.UTC(year + 1, 0, 1))
			: period === "month"
				? new Date(Date.UTC(year, month + 1, 1))
				: new Date(start.getTime() + 7 * 86_400_000);
	const iso = (date: Date) => date.toISOString().slice(0, 10);
	const buckets: string[] = [];
	if (period === "year")
		for (let m = 0; m < 12; m++)
			buckets.push(`${year}-${String(m + 1).padStart(2, "0")}`);
	else
		for (let t = start.getTime(); t < end.getTime(); t += 86_400_000)
			buckets.push(iso(new Date(t)));
	return { from: iso(start), to: iso(end), buckets };
}

/** The chart bucket an entry falls in: its month for a year, else its day. */
export const bucketOf = (period: UsagePeriod, at: string) =>
	at.slice(0, period === "year" ? 7 : 10);

/** The anchor date one period earlier (-1) or later (+1). */
export function shiftPeriod(period: UsagePeriod, anchor: string, step: 1 | -1) {
	const day = new Date(`${anchor}T00:00:00Z`);
	if (period === "week") day.setUTCDate(day.getUTCDate() + 7 * step);
	else if (period === "month") day.setUTCMonth(day.getUTCMonth() + step, 1);
	else day.setUTCFullYear(day.getUTCFullYear() + step, 0, 1);
	return day.toISOString().slice(0, 10);
}
