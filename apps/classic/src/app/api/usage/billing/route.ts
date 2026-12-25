import { notLocalRequest } from "@/hyperframes/server-request";
import {
	anthropicBilling,
	openAiBilling,
	openArtBilling,
} from "@/usage/billing";

export const runtime = "nodejs";

/** The providers' own billing totals for this month; asked only when the page asks. */
export async function GET(request: Request) {
	const denied = notLocalRequest(
		request,
		"Billing totals are only available in the local app.",
	);
	if (denied) return denied;
	const [openai, anthropic, openart] = await Promise.all([
		openAiBilling(process.env.OPENAI_ADMIN_KEY?.trim()).catch(() => ({
			status: "error" as const,
			note: "OpenAI's costs API could not be reached.",
		})),
		anthropicBilling(process.env.ANTHROPIC_ADMIN_KEY?.trim()).catch(() => ({
			status: "error" as const,
			note: "Anthropic's cost report could not be reached.",
		})),
		openArtBilling(),
	]);
	return Response.json(
		{ openai, anthropic, openart },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
