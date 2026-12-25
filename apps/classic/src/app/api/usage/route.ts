import { notLocalRequest } from "@/hyperframes/server-request";
import {
	readBudget,
	readLedger,
	recordUsage,
	saveBudget,
} from "@/usage/ledger";
import {
	budgetSchema,
	monthKey,
	MEDIA_PRICES_CHECKED,
	PRICES_CHECKED,
	summarizeUsage,
	usageEntryInputSchema,
} from "@/usage/usage";

export const runtime = "nodejs";

const LOCAL_ONLY =
	"Usage is only available in the local app, where the ledger is kept.";
const json = (body: unknown, status = 200) =>
	Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** One month of the ledger, summarised, with the budget and its warnings. */
export async function GET(request: Request) {
	const denied = notLocalRequest(request, LOCAL_ONLY);
	if (denied) return denied;
	const requested = new URL(request.url).searchParams.get("month");
	const month =
		requested && /^\d{4}-(0[1-9]|1[0-2])$/.test(requested)
			? requested
			: monthKey();
	const [entries, budget] = await Promise.all([
		readLedger(month),
		readBudget(),
	]);
	return json({
		month,
		pricesChecked: PRICES_CHECKED,
		mediaPricesChecked: MEDIA_PRICES_CHECKED,
		budget,
		summary: summarizeUsage(entries, budget),
		recent: entries.slice(-50).reverse(),
	});
}

/** A call the local app's browser made straight to a provider. */
export async function POST(request: Request) {
	const denied = notLocalRequest(request, LOCAL_ONLY);
	if (denied) return denied;
	const entry = usageEntryInputSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!entry.success)
		return json({ error: "The usage record is invalid." }, 400);
	await recordUsage(entry.data);
	return json({ ok: true });
}

export async function PUT(request: Request) {
	const denied = notLocalRequest(request, LOCAL_ONLY);
	if (denied) return denied;
	const budget = budgetSchema.safeParse(await request.json().catch(() => null));
	if (!budget.success) return json({ error: "The budget is invalid." }, 400);
	await saveBudget(budget.data);
	return json({ budget: budget.data });
}
