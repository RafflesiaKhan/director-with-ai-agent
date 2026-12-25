import { klipySearchUrl } from "@/gifs/klipy";
import { keyProviders, providerIds } from "@/settings/provider-keys";
import {
	guardProviderRequest,
	providerError,
	providerKey,
} from "@/settings/server-keys";

export async function POST(request: Request) {
	const denied = guardProviderRequest(request);
	if (denied) return denied;
	const provider = providerIds.find(
		(id) => id === new URL(request.url).searchParams.get("provider"),
	);
	if (!provider) return providerError("Choose an API provider.", 400);
	const { key, refused } = providerKey(request, provider);
	if (refused) return refused;
	const { label } = keyProviders[provider];
	const bearer = { Authorization: `Bearer ${key}` };
	const checks = {
		openai: ["https://api.openai.com/v1/models", bearer],
		anthropic: [
			"https://api.anthropic.com/v1/models?limit=1",
			{ "x-api-key": key, "anthropic-version": "2023-06-01" },
		],
		xai: ["https://api.x.ai/v1/models", bearer],
		kimi: ["https://api.moonshot.ai/v1/models", bearer],
		deepseek: ["https://api.deepseek.com/models", bearer],
		gemini: [
			"https://generativelanguage.googleapis.com/v1beta/models?pageSize=1",
			{ "x-goog-api-key": key },
		],
		elevenlabs: [
			"https://api.elevenlabs.io/v2/voices?page_size=1",
			{ "xi-api-key": key },
		],
		freesound: [
			"https://freesound.org/apiv2/search/text/?query=click&page_size=1&fields=id",
			{ Authorization: `Token ${key}` },
		],
		pexels: [
			"https://api.pexels.com/v1/curated?per_page=1",
			{ Authorization: key },
		],
		pixabay: [
			`https://pixabay.com/api/?q=sky&per_page=3&key=${encodeURIComponent(key)}`,
			{},
		],
		klipy: [klipySearchUrl({ query: "", page: 1 }, key), {}],
		youtube: [
			"https://youtube.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1",
			{ "x-goog-api-key": key },
		],
	} satisfies Record<typeof provider, [string | URL, HeadersInit]>;
	const [url, headers] = checks[provider];
	if (provider === "klipy" && url instanceof URL)
		url.searchParams.set("per_page", "1");
	try {
		const response = await fetch(url, {
			headers,
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([request.signal, AbortSignal.timeout(10000)]),
		});
		await response.body?.cancel();
		if (response.ok)
			return Response.json(
				{ ok: true },
				{ headers: { "Cache-Control": "no-store" } },
			);
		if ([400, 401, 403, 404].includes(response.status))
			return providerError(`${label} rejected the key or its access.`, 422);
		if (response.status === 429)
			return providerError(
				`${label} reached its rate limit. Try again shortly.`,
				429,
			);
	} catch {
		// Network errors can include the credential-bearing upstream URL.
	}
	return providerError(
		`Could not verify access to ${label}. Try again shortly.`,
		502,
	);
}
