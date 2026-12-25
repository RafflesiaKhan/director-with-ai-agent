import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { anthropicBilling, openAiBilling, openArtBilling } from "./billing";
import {
	readBudget,
	readLedger,
	readLedgerRange,
	recordUsage,
	saveBudget,
} from "./ledger";
import {
	bucketOf,
	periodRange,
	priceUsage,
	tokenCostUsd,
	shiftPeriod,
	replyTokens,
	summarizeUsage,
	type UsageEntry,
} from "./usage";

const entry = (fields: Partial<UsageEntry>): UsageEntry => ({
	at: "2026-12-07T10:00:00.000Z",
	provider: "openai",
	model: "gpt-6.1-terra",
	job: "chat",
	units: { input: 1000, output: 100 },
	costUsd: 0.0015,
	...fields,
});

describe("prices and tokens", () => {
	test("text models are priced per 1M tokens; unknown models are not priced", () => {
		expect(
			priceUsage({
				provider: "openai",
				model: "gpt-6.1-terra",
				job: "chat",
				units: { input: 1_000_000, output: 200_000 },
			}),
		).toBeCloseTo(2);
		expect(
			priceUsage({
				provider: "openart",
				model: "nano-banana-pro",
				job: "image",
				units: { images: 1, credits: 90 },
			}),
		).toBeNull();
		expect(
			priceUsage({
				provider: "anthropic",
				model: "gpt-6.1-terra",
				job: "chat",
				units: { input: 10 },
			}),
		).toBeNull();
	});
	test("cached Anthropic input is priced at 0.1× (reads) and 1.25× (writes)", () => {
		// Sonnet 5.5: $2 input, $10 output per 1M. 1M input = 100k fresh + 800k read + 100k written.
		expect(
			priceUsage({
				provider: "anthropic",
				model: "claude-sonnet-5-5",
				job: "hyperframes",
				units: {
					input: 1_000_000,
					cacheRead: 800_000,
					cacheWrite: 100_000,
					output: 0,
				},
			}),
		).toBeCloseTo(0.2 + 0.16 + 0.25);
		expect(
			tokenCostUsd(
				{ input: 2, output: 10 },
				{
					input: 1_000_000,
					cacheRead: 800_000,
					cacheWrite: 100_000,
					output: 100_000,
				},
			),
		).toBeCloseTo(0.61 + 1);
	});
	test("image and voice models are priced from the dated media table", () => {
		const at = new Date("2026-12-07T10:00:00.000Z");
		expect(
			priceUsage(
				{
					provider: "openai",
					model: "gpt-image-2.5-flare",
					job: "image",
					units: { images: 1, input: 1_000_000, output: 1_000_000 },
				},
				at,
			),
		).toBeCloseTo(35);
		expect(
			priceUsage(
				{
					provider: "gemini",
					model: "gemini-3.1-flash-image",
					job: "image",
					units: { input: 1_000_000, output: 1_000_000, textOutput: 1_000_000 },
				},
				at,
			),
		).toBeCloseTo(63.5);
		const speech = {
			provider: "gemini" as const,
			model: "gemini-3.8-flash-tts",
			job: "voice" as const,
			units: { characters: 40, input: 1_000_000, output: 1_000_000 },
		};
		expect(priceUsage(speech, at)).toBeCloseTo(9.5);
		expect(priceUsage(speech, new Date("2027-01-01T00:00:00Z"))).toBeCloseTo(
			19,
		);
		expect(
			priceUsage(
				{
					provider: "elevenlabs",
					model: "eleven_v3",
					job: "voice",
					units: { characters: 500 },
				},
				at,
			),
		).toBeCloseTo(0.04);
		expect(
			priceUsage(
				{
					provider: "elevenlabs",
					model: "eleven_v4_turbo",
					job: "voice",
					units: { characters: 1000 },
				},
				at,
			),
		).toBeCloseTo(0.04);
	});
	test("reads Responses, Messages (with cache) and chat-completions usage", () => {
		expect(
			replyTokens({ usage: { input_tokens: 10, output_tokens: 2 } }),
		).toEqual({ input: 10, output: 2 });
		expect(
			replyTokens({
				usage: {
					input_tokens: 10,
					cache_read_input_tokens: 90,
					cache_creation_input_tokens: 5,
					output_tokens: 3,
				},
			}),
		).toEqual({ input: 105, cacheRead: 90, cacheWrite: 5, output: 3 });
		expect(
			replyTokens({ usage: { prompt_tokens: 7, completion_tokens: 1 } }),
		).toEqual({ input: 7, output: 1 });
		expect(
			replyTokens({
				usage: {
					total_input_tokens: 20,
					total_output_tokens: 1130,
					total_thought_tokens: 40,
					output_tokens_by_modality: [
						{ modality: "image", tokens: 1120 },
						{ modality: "text", tokens: 10 },
					],
				},
			}),
		).toEqual({ input: 20, output: 1120, textOutput: 50 });
		expect(
			replyTokens({
				usage: { total_input_tokens: 5, total_output_tokens: 300 },
			}),
		).toEqual({ input: 5, output: 300, textOutput: 0 });
		expect(replyTokens({ data: [] })).toBeNull();
	});
});

describe("summarizeUsage", () => {
	test("totals by provider, model, job, project and day; warns at 80% and 100%", () => {
		const entries = [
			entry({ costUsd: 4, projectId: "p1" }),
			entry({
				provider: "anthropic",
				model: "claude-sonnet-5-5",
				job: "editor",
				costUsd: 5,
				at: "2026-12-08T10:00:00.000Z",
			}),
			entry({
				provider: "openart",
				model: "nano-banana-pro",
				job: "image",
				units: { images: 1, credits: 90 },
				costUsd: null,
			}),
		];
		const summary = summarizeUsage(entries, {
			monthlyUsd: 10,
			providers: { openai: 4, anthropic: 20, openart: 100 },
		});
		expect(summary.cost).toBe(9);
		expect(summary.calls).toBe(3);
		expect(summary.byProvider.find((row) => row.key === "openart")).toEqual({
			key: "openart",
			cost: 0,
			unpriced: 1,
			calls: 1,
			units: { images: 1, credits: 90 },
			credits: 90,
		});
		expect(
			summarizeUsage([entry({}), entry({ units: { input: 5, output: 1 } })], {
				monthlyUsd: 0,
				providers: {},
			}).byModel[0].units,
		).toEqual({ input: 1005, output: 101 });
		expect(summary.byProject.map((row) => row.key)).toEqual(["", "p1"]);
		expect(summary.byDay.map((row) => row.key)).toEqual([
			"2026-12-07",
			"2026-12-08",
		]);
		expect(summary.warnings).toEqual([
			{ scope: "total", share: 0.9, level: "near" },
			{ scope: "openai", share: 1, level: "over" },
			{ scope: "openart", share: 0.9, level: "near" },
		]);
		expect(
			summarizeUsage(entries, { monthlyUsd: 0, providers: {} }).warnings,
		).toEqual([]);
	});
});

describe("periods", () => {
	test("weeks start on Monday; months and years have day and month buckets", () => {
		const week = periodRange("week", "2026-12-07");
		expect([week.from, week.to]).toEqual(["2026-12-07", "2026-12-14"]);
		expect(periodRange("week", "2026-12-13").from).toBe("2026-12-07");
		expect(periodRange("week", "2027-01-01")).toMatchObject({
			from: "2026-12-28",
			to: "2027-01-04",
		});
		const february = periodRange("month", "2028-02-15");
		expect([february.from, february.to, february.buckets.length]).toEqual([
			"2028-02-01",
			"2028-03-01",
			29,
		]);
		const year = periodRange("year", "2026-06-30");
		expect([year.from, year.to, year.buckets[11]]).toEqual([
			"2026-01-01",
			"2027-01-01",
			"2026-12",
		]);
		expect(bucketOf("year", "2026-12-07T10:00:00.000Z")).toBe("2026-12");
		expect(bucketOf("week", "2026-12-07T10:00:00.000Z")).toBe("2026-12-07");
		expect(shiftPeriod("week", "2026-12-07", -1)).toBe("2026-11-30");
		expect(shiftPeriod("month", "2026-01-31", 1)).toBe("2026-02-01");
		expect(shiftPeriod("year", "2026-12-07", -1)).toBe("2025-01-01");
	});
});

describe("ledger", () => {
	const local = process.env.OPENCUT_LOCAL;
	afterEach(() => {
		process.env.OPENCUT_LOCAL = local;
	});
	test("the local app appends priced lines per month; other builds record nothing", async () => {
		const root = await mkdtemp(join(tmpdir(), "usage-"));
		const now = new Date("2026-12-07T10:00:00.000Z");
		const call = {
			provider: "anthropic" as const,
			model: "claude-haiku-5-5",
			job: "chat" as const,
			units: { input: 2_000_000, output: 0 },
			projectId: "p1",
		};
		process.env.OPENCUT_LOCAL = "";
		await recordUsage(call, root, now);
		expect(await readLedger("2026-12", root)).toEqual([]);
		process.env.OPENCUT_LOCAL = "1";
		await recordUsage(call, root, now);
		await recordUsage({ ...call, provider: "nope" as "openai" }, root, now);
		expect(await readLedger("2026-12", root)).toEqual([
			{ at: now.toISOString(), ...call, costUsd: 0.2 },
		]);
		expect(
			await readFile(join(root, "ledger-2026-12.jsonl"), "utf8"),
		).not.toContain("key");
		await recordUsage(call, root, new Date("2027-01-02T10:00:00.000Z"));
		expect(
			(await readLedgerRange("2026-12-28", "2027-01-04", root)).map(({ at }) =>
				at.slice(0, 10),
			),
		).toEqual(["2027-01-02"]);
		expect(
			await readLedgerRange("2026-12-01", "2027-01-02", root),
		).toHaveLength(1);
		expect(await readBudget(root)).toEqual({ monthlyUsd: 0, providers: {} });
		await saveBudget({ monthlyUsd: 25, providers: { openart: 500 } }, root);
		expect(await readBudget(root)).toEqual({
			monthlyUsd: 25,
			providers: { openart: 500 },
		});
	});
});

describe("billing", () => {
	const now = new Date("2026-12-07T10:00:00.000Z");
	test("OpenAI sums this month's cost buckets with the admin key", async () => {
		const urls: string[] = [];
		const result = await openAiBilling("sk-admin", now, (async (url: URL) => {
			urls.push(String(url));
			return Response.json({
				data: [
					{ results: [{ amount: { value: 1.25, currency: "usd" } }] },
					{ results: [] },
					{ results: [{ amount: { value: 0.5, currency: "usd" } }] },
				],
				has_more: false,
			});
		}) as unknown as typeof fetch);
		expect(result).toMatchObject({ status: "ok", amountUsd: 1.75 });
		expect(urls[0]).toContain(`start_time=${Date.UTC(2026, 11, 1) / 1000}`);
		expect((await openAiBilling(undefined, now)).status).toBe("no-key");
	});
	test("Anthropic's cents become dollars and pages are followed", async () => {
		let calls = 0;
		const result = await anthropicBilling("sk-ant-admin", now, (async () => {
			calls += 1;
			return Response.json(
				calls === 1
					? {
							data: [{ results: [{ amount: "123.45", currency: "USD" }] }],
							has_more: true,
							next_page: "next",
						}
					: {
							data: [{ results: [{ amount: "76.55", currency: "USD" }] }],
							has_more: false,
						},
			);
		}) as unknown as typeof fetch);
		expect(result).toMatchObject({ status: "ok", amountUsd: 2 });
		const refused = await anthropicBilling(
			"sk-ant-api",
			now,
			(async () =>
				new Response("", { status: 401 })) as unknown as typeof fetch,
		);
		expect(refused.status).toBe("error");
	});
	test("OpenArt reports credits from the CLI, or how to sign in", async () => {
		expect(
			await openArtBilling(async () =>
				JSON.stringify({ user: { uid: "u" }, plan: "Plus", credits: 7910 }),
			),
		).toMatchObject({ status: "ok", credits: 7910, plan: "Plus" });
		expect(
			(
				await openArtBilling(async () => {
					throw new Error("not signed in");
				})
			).status,
		).toBe("no-key");
	});
});
