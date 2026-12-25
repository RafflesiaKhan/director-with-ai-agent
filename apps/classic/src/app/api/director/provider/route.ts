import { z } from "zod";
import { directorModels } from "@/director/models";
import { directorSender } from "@/director/provider-server";
import {
	guardProviderRequest,
	localProviderRequest,
	providerError,
	providerKey,
} from "@/settings/server-keys";

const supported = z.enum(["openai", "anthropic"]);
const payloadSchema = z.looseObject({ model: z.string() });
// Only the fields the Director and Editor loops send are forwarded.
const forwarded = {
	openai: [
		"model",
		"input",
		"tools",
		"include",
		"max_output_tokens",
		"reasoning",
		"text",
	],
	anthropic: [
		"model",
		"system",
		"messages",
		"tools",
		"max_tokens",
		"output_config",
	],
} as const;

// Each call is bounded below by the 55 s provider timeout.
export const maxDuration = 60;

export async function POST(request: Request) {
	const denied = guardProviderRequest(request);
	if (denied) return denied;
	// Local calls continue through the existing Director endpoint and bridge.
	if (localProviderRequest(request))
		return providerError("Use the local Director endpoint.", 403);
	const provider = supported.safeParse(
		new URL(request.url).searchParams.get("provider"),
	);
	if (!provider.success)
		return providerError("Choose OpenAI or Anthropic for this turn.", 400);
	const { key, refused } = providerKey(request, provider.data);
	if (refused) return refused;
	if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
		return providerError("Expected a JSON model request.", 415);

	try {
		const raw = await request.text();
		if (raw.length > 1_000_000)
			return providerError("The model request is too large.", 413);
		const payload = payloadSchema.safeParse(JSON.parse(raw));
		if (
			!payload.success ||
			!directorModels.some(
				({ id, provider: owner }) =>
					owner === provider.data && id === payload.data.model,
			)
		)
			return providerError("Select an available model for this provider.", 400);
		const body: Record<string, unknown> = Object.fromEntries(
			forwarded[provider.data]
				.filter((field) => field in payload.data)
				.map((field) => [field, payload.data[field]]),
		);
		if (provider.data === "openai") body.store = false;
		const signal = AbortSignal.any([
			request.signal,
			AbortSignal.timeout(55_000),
		]);
		const data = await directorSender(provider.data, key, false)(body, signal);
		return Response.json(data, { headers: { "Cache-Control": "no-store" } });
	} catch (cause) {
		if (cause instanceof Response) return cause;
		if (cause instanceof SyntaxError)
			return providerError("The model request or response was invalid.", 400);
		return providerError(
			"The provider request failed. Try again shortly.",
			502,
		);
	}
}
