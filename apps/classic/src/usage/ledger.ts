import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	type Budget,
	budgetSchema,
	emptyBudget,
	monthKey,
	priceUsage,
	type UsageEntry,
	type UsageEntryInput,
	usageEntryInputSchema,
} from "./usage";

// Server-only: the ledger lives in the local workspace folder, one JSON line per call.
export const usageRoot = () =>
	join(
		process.env.OPENCUT_WORKSPACE_DIR ||
			join(process.cwd(), ".opencut-workspace"),
		"usage",
	);

const ledgerPath = (root: string, month: string) =>
	join(root, `ledger-${month}.jsonl`);

/**
 * Appends one priced call to this month's ledger. Only the local app keeps a ledger, and
 * recording never fails the call it describes: a write error is dropped.
 */
export async function recordUsage(
	input: UsageEntryInput,
	root = usageRoot(),
	now = new Date(),
) {
	if (process.env.OPENCUT_LOCAL !== "1") return;
	const parsed = usageEntryInputSchema.safeParse(input);
	if (!parsed.success) return;
	const entry: UsageEntry = {
		at: now.toISOString(),
		...parsed.data,
		costUsd: priceUsage(parsed.data, now),
	};
	try {
		await mkdir(root, { recursive: true });
		await appendFile(
			ledgerPath(root, monthKey(now)),
			`${JSON.stringify(entry)}\n`,
		);
	} catch {}
}

/** Entries from `from` (inclusive) to `to` (exclusive), both YYYY-MM-DD, across monthly files. */
export async function readLedgerRange(
	from: string,
	to: string,
	root = usageRoot(),
) {
	const months: string[] = [];
	const cursor = new Date(`${from.slice(0, 7)}-01T00:00:00Z`);
	while (monthKey(cursor) <= to.slice(0, 7)) {
		months.push(monthKey(cursor));
		cursor.setUTCMonth(cursor.getUTCMonth() + 1);
	}
	const entries = (
		await Promise.all(months.map((month) => readLedger(month, root)))
	).flat();
	return entries.filter(({ at }) => at >= from && at < to);
}

export async function readLedger(month: string, root = usageRoot()) {
	const text = await readFile(ledgerPath(root, month), "utf8").catch(() => "");
	return text.split("\n").flatMap((line) => {
		try {
			return line ? [JSON.parse(line) as UsageEntry] : [];
		} catch {
			return [];
		}
	});
}

export async function readBudget(root = usageRoot()): Promise<Budget> {
	const raw = await readFile(join(root, "budget.json"), "utf8").catch(
		() => null,
	);
	if (!raw) return emptyBudget;
	try {
		const parsed = budgetSchema.safeParse(JSON.parse(raw));
		return parsed.success ? parsed.data : emptyBudget;
	} catch {
		return emptyBudget;
	}
}

export async function saveBudget(budget: Budget, root = usageRoot()) {
	await mkdir(root, { recursive: true });
	await writeFile(join(root, "budget.json"), JSON.stringify(budget, null, 2));
}
