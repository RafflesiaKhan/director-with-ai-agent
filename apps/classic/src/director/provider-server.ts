import { directorProviders, type DirectorProvider } from "./models";
import { providerError, scrubProviderJson } from "@/settings/server-keys";
import { recordUsage } from "@/usage/ledger";
import { replyTokens, type usageJobs } from "@/usage/usage";

export function directorSender(
	provider: DirectorProvider,
	key: string,
	local: boolean,
	usage?: { job: (typeof usageJobs)[number]; projectId?: string },
) {
	const { label } = directorProviders[provider];
	const url = {
		openai: "https://api.openai.com/v1/responses",
		anthropic: "https://api.anthropic.com/v1/messages",
		xai: "https://api.x.ai/v1/responses",
		kimi: "https://api.moonshot.ai/v1/chat/completions",
		// Listed for completeness: the Director does not offer DeepSeek.
		deepseek: "https://api.deepseek.com/anthropic/v1/messages",
	}[provider];
	const auth: Record<string, string> =
		provider === "anthropic"
			? { "x-api-key": key, "anthropic-version": "2023-06-01" }
			: { Authorization: `Bearer ${key}` };
	return async (body: Record<string, unknown>, signal: AbortSignal) => {
		const response = await fetch(url, {
			method: "POST",
			headers: { ...auth, "Content-Type": "application/json" },
			redirect: "error",
			cache: "no-store",
			signal,
			body: JSON.stringify(body),
		});
		if (!response.ok) {
			await response.body?.cancel();
			if (response.status === 401 || response.status === 403)
				throw providerError(
					`${label} rejected the key or model access. Check ${local ? "Classic’s local settings" : "Settings → Your API keys"}.`,
					502,
				);
			if (response.status === 429)
				throw providerError(
					`${label} reached its rate or quota limit. Check your provider account or retry shortly.`,
					502,
				);
			throw providerError(
				`${label} could not answer (HTTP ${response.status}). Check model access and retry.`,
				502,
			);
		}
		const output = await response.json();
		const tokens = replyTokens(output);
		if (local && usage && tokens)
			await recordUsage({
				provider,
				model: String(body.model),
				job: usage.job,
				units: tokens,
				...(usage.projectId && { projectId: usage.projectId }),
			});
		return (local ? output : scrubProviderJson(output, key)) as Record<
			string,
			unknown
		>;
	};
}
