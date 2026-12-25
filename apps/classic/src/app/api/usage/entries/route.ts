import { notLocalRequest } from "@/hyperframes/server-request";
import { readLedgerRange } from "@/usage/ledger";

export const runtime = "nodejs";

const day = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** Ledger entries for a date range (`from` inclusive, `to` exclusive, at most about a year). */
export async function GET(request: Request) {
	const denied = notLocalRequest(
		request,
		"Usage is only available in the local app, where the ledger is kept.",
	);
	if (denied) return denied;
	const params = new URL(request.url).searchParams;
	const from = params.get("from") ?? "";
	const to = params.get("to") ?? "";
	const span = (Date.parse(to) - Date.parse(from)) / 86_400_000;
	if (!day.test(from) || !day.test(to) || !(span > 0 && span <= 366))
		return Response.json(
			{ error: "Ask for a range of up to a year as YYYY-MM-DD dates." },
			{ status: 400 },
		);
	return Response.json(
		{ entries: await readLedgerRange(from, to) },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
