import { providerFetch } from "@/settings/browser-keys";
import { isLocalWorkspace } from "@/services/storage/local-workspace";
import { recordBrowserUsage } from "@/usage/client";
import { replyTokens } from "@/usage/usage";

export const OPENAI_MODELS = [
	{ id: "gpt-image-2.5-flare", label: "GPT Image 2.5 Flare (fast)" },
	{ id: "gpt-image-2.5-sunburst", label: "GPT Image 2.5 Sunburst (precise)" },
	{ id: "gpt-image-2", label: "GPT Image 2" },
];

export function requestImage(
	provider: "gemini" | "openai",
	apiKey: string,
	body: Record<string, unknown>,
) {
	const init = {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	};
	if (!isLocalWorkspace()) {
		if (init.body.length > 4_000_000)
			throw new Error(
				"The hosted image request is too large. Use smaller reference images.",
			);
		return providerFetch(`/api/ai-image?provider=${provider}`, provider, init);
	}
	const sent =
		provider === "gemini"
			? fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
					...init,
					headers: { ...init.headers, "x-goog-api-key": apiKey },
				})
			: fetch("https://api.openai.com/v1/images/generations", {
					...init,
					headers: { ...init.headers, Authorization: `Bearer ${apiKey}` },
				});
	// The local app calls the provider from this tab, so the ledger hears of it from here.
	return sent.then((response) => {
		if (response.ok)
			response
				.clone()
				.json()
				.then((reply) => {
					const tokens = replyTokens(reply);
					recordBrowserUsage({
						provider,
						model: String(body.model),
						job: "image",
						units: { images: 1, ...(tokens ?? {}) },
					});
				})
				.catch(() => {});
		return response;
	});
}
