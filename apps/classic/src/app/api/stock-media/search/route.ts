import {
	guardProviderRequest,
	providerError,
	localProviderRequest,
	providerKey,
	scrubProviderJson,
} from "@/settings/server-keys";
import { validKey } from "@/settings/provider-keys";
import { stockProviderNeedsKey, stockRequestSchema } from "@/stock-media/types";
import { searchStockProvider } from "@/stock-media/providers";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
	const refused = guardProviderRequest(request);
	if (refused) return refused;
	return Response.json(
		{
			pexels: Boolean(providerKey(request, "pexels").key),
			pixabay: Boolean(providerKey(request, "pixabay").key),
		},
		{ headers: { "Cache-Control": "no-store" } },
	);
}

export async function POST(request: Request): Promise<Response> {
	const denied = guardProviderRequest(request);
	if (denied) return denied;
	try {
		let body: unknown;
		try {
			body = await request.json();
		} catch {
			return Response.json({ error: "Invalid stock search." }, { status: 400 });
		}
		const input = stockRequestSchema.safeParse(body);
		if (!input.success)
			return Response.json({ error: "Invalid stock search." }, { status: 400 });
		const provider = input.data.provider;
		let key = "";
		if (stockProviderNeedsKey(provider)) {
			const access = providerKey(request, provider);
			const legacy = request.headers.get("x-stock-api-key")?.trim() ?? "";
			// Keep the existing local Stock panel's session-key fallback.
			const local = localProviderRequest(request);
			if (access.refused && !local) return access.refused;
			key = access.key ?? (local ? legacy : "");
			if (!validKey(key) || key.length > 512)
				return providerError(
					`Add your ${provider === "pexels" ? "Pexels" : "Pixabay"} key in Settings → Your API keys.`,
					401,
				);
		}
		const result = await searchStockProvider(
			input.data,
			key,
			AbortSignal.any([
				request.signal,
				// Openverse can take ~15 s to answer; the keyed providers are faster.
				AbortSignal.timeout(provider === "openverse" ? 30000 : 15000),
			]),
		);
		return Response.json(
			key && !localProviderRequest(request)
				? scrubProviderJson(result, key)
				: result,
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch (error) {
		// Provider response bodies can echo credentials; return only our own messages.
		const message =
			error instanceof Error &&
			!["ZodError", "SyntaxError"].includes(error.name) &&
			/^(The provider rejected|Search limit reached|Stock search unavailable)/.test(
				error.message,
			)
				? error.message
				: "Could not search this provider. Check your connection and try again.";
		return Response.json({ error: message }, { status: 502 });
	}
}
