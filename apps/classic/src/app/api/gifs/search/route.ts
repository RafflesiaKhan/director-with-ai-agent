import { gifRequestSchema, searchKlipy } from "@/gifs/klipy";
import {
	localProviderRequest,
	providerError,
	providerKey,
	scrubProviderJson,
} from "@/settings/server-keys";

export async function GET(request: Request) {
	const { key, refused } = providerKey(request, "klipy");
	if (refused) return refused;
	const params = new URL(request.url).searchParams;
	const input = gifRequestSchema.safeParse({
		query: params.get("query") ?? "",
		page: params.get("page") ?? "1",
	});
	if (!input.success)
		return providerError("Enter a GIF search of up to 100 characters.", 400);
	try {
		const result = await searchKlipy(
			input.data,
			key,
			AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
		);
		return Response.json(
			localProviderRequest(request) ? result : scrubProviderJson(result, key),
			{
				headers: { "Cache-Control": "no-store" },
			},
		);
	} catch (error) {
		return providerError(
			error instanceof Error &&
				(localProviderRequest(request)
					? /^(GIF search|KLIPY rejected)/
					: /^GIF search/
				).test(error.message)
				? error.message
				: "GIF search failed. Check your KLIPY key and try again.",
			502,
		);
	}
}
