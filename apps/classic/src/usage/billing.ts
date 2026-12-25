import { execFile } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

/**
 * The providers' own billing for this month (plan 27 · U3), shown beside the ledger and
 * never merged with it. OpenAI and Anthropic need an admin key (account totals only);
 * OpenArt reports its credit balance through the signed-in CLI.
 */

export type Billing =
	| { status: "ok"; amountUsd: number; note: string }
	| { status: "ok"; credits: number; plan: string; note: string }
	| { status: "no-key"; note: string }
	| { status: "error"; note: string };

type Fetch = typeof fetch;
const monthStart = (now: Date) =>
	new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

const openAiCosts = z.object({
	data: z.array(
		z.object({
			results: z.array(z.object({ amount: z.object({ value: z.number() }) })),
		}),
	),
	has_more: z.boolean().optional(),
	next_page: z.string().nullish(),
});

export async function openAiBilling(
	key: string | undefined,
	now = new Date(),
	fetchImpl: Fetch = fetch,
): Promise<Billing> {
	if (!key)
		return {
			status: "no-key",
			note: "Add OPENAI_ADMIN_KEY (an organization admin key) to .env.local to see OpenAI's billed total.",
		};
	let amount = 0;
	let page: string | null | undefined;
	for (let round = 0; round < 3; round++) {
		const url = new URL("https://api.openai.com/v1/organization/costs");
		url.searchParams.set(
			"start_time",
			String(Math.floor(monthStart(now).getTime() / 1000)),
		);
		url.searchParams.set("bucket_width", "1d");
		url.searchParams.set("limit", "31");
		if (page) url.searchParams.set("page", page);
		const response = await fetchImpl(url, {
			headers: { Authorization: `Bearer ${key}` },
			redirect: "error",
			cache: "no-store",
		});
		if (!response.ok)
			return {
				status: "error",
				note: `OpenAI's costs API answered HTTP ${response.status}. It needs an organization admin key.`,
			};
		const body = openAiCosts.safeParse(await response.json());
		if (!body.success)
			return {
				status: "error",
				note: "OpenAI's costs reply could not be read.",
			};
		for (const bucket of body.data.data)
			for (const result of bucket.results) amount += result.amount.value;
		if (!body.data.has_more || !body.data.next_page) break;
		page = body.data.next_page;
	}
	return {
		status: "ok",
		amountUsd: amount,
		note: "Billed this month, from OpenAI's costs API (it can lag by a few hours).",
	};
}

const anthropicCosts = z.object({
	data: z.array(
		z.object({ results: z.array(z.object({ amount: z.string() })) }),
	),
	has_more: z.boolean(),
	next_page: z.string().nullish(),
});

export async function anthropicBilling(
	key: string | undefined,
	now = new Date(),
	fetchImpl: Fetch = fetch,
): Promise<Billing> {
	if (!key)
		return {
			status: "no-key",
			note: "Add ANTHROPIC_ADMIN_KEY (an Admin API key from the Console) to .env.local to see Anthropic's billed total.",
		};
	let cents = 0;
	let page: string | null | undefined;
	for (let round = 0; round < 3; round++) {
		const url = new URL(
			"https://api.anthropic.com/v1/organizations/cost_report",
		);
		url.searchParams.set("starting_at", monthStart(now).toISOString());
		url.searchParams.set("limit", "31");
		if (page) url.searchParams.set("page", page);
		const response = await fetchImpl(url, {
			headers: { "x-api-key": key, "anthropic-version": "2023-06-01" },
			redirect: "error",
			cache: "no-store",
		});
		if (!response.ok)
			return {
				status: "error",
				note: `Anthropic's cost report answered HTTP ${response.status}. It needs an Admin API key.`,
			};
		const body = anthropicCosts.safeParse(await response.json());
		if (!body.success)
			return {
				status: "error",
				note: "Anthropic's cost report could not be read.",
			};
		for (const bucket of body.data.data)
			for (const result of bucket.results) cents += Number(result.amount) || 0;
		if (!body.data.has_more || !body.data.next_page) break;
		page = body.data.next_page;
	}
	return {
		status: "ok",
		// The report gives cents as decimal strings.
		amountUsd: cents / 100,
		note: "Billed this month, from Anthropic's cost report (priority-tier costs are not in it).",
	};
}

const openArtAccount = z.object({ plan: z.string(), credits: z.number() });
export type RunOpenArt = () => Promise<string>;
export const runOpenArtAccount: RunOpenArt = async () => {
	// Fixed executable and arguments; the CLI keeps its own sign-in.
	const env = { ...process.env };
	delete env.OPENART_TOKEN;
	const { stdout } = await promisify(execFile)(
		join(homedir(), ".local", "bin", "openart"),
		["account", "--json", "--no-input", "--timeout", "15s"],
		{ timeout: 20_000, maxBuffer: 128_000, env },
	);
	return stdout;
};

export async function openArtBilling(
	run: RunOpenArt = runOpenArtAccount,
): Promise<Billing> {
	try {
		const account = openArtAccount.safeParse(JSON.parse(await run()));
		if (!account.success)
			return {
				status: "error",
				note: "OpenArt's account reply could not be read.",
			};
		return {
			status: "ok",
			credits: account.data.credits,
			plan: account.data.plan,
			note: "Credits left now, from the OpenArt CLI.",
		};
	} catch {
		return {
			status: "no-key",
			note: "Sign in with the OpenArt CLI (openart login) to see the credit balance.",
		};
	}
}
