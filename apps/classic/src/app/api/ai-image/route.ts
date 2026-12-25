import { z } from "zod";
import { GEMINI_MODELS } from "@/ai-image/gemini-image";
import { OPENAI_MODELS } from "@/ai-image/image-request";
import {
	guardProviderRequest,
	localProviderRequest,
	providerError,
	providerKey,
	scrubProviderJson,
} from "@/settings/server-keys";
import { keyProviders } from "@/settings/provider-keys";

const payloadSchema = z.looseObject({ model: z.string() });

// Image calls are bounded below by the 55 s provider timeout.
export const maxDuration = 60;

export async function POST(request: Request) {
	const denied = guardProviderRequest(request);
	if (denied) return denied;
	if (localProviderRequest(request))
		return providerError("Use the existing image panel in the local app.", 403);
	const provider = new URL(request.url).searchParams.get("provider");
	if (provider !== "openai" && provider !== "gemini")
		return providerError("Choose Google Gemini or OpenAI for images.", 400);
	const { key, refused } = providerKey(request, provider);
	if (refused) return refused;
	if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
		return providerError("Expected a JSON image request.", 415);

	const openai = provider === "openai";
	const label = keyProviders[provider].label;
	const models = openai ? OPENAI_MODELS : GEMINI_MODELS;
	const url = openai
		? "https://api.openai.com/v1/images/generations"
		: "https://generativelanguage.googleapis.com/v1beta/interactions";
	const auth: Record<string, string> = openai
		? { Authorization: `Bearer ${key}` }
		: { "x-goog-api-key": key };
	try {
		const raw = await request.text();
		if (raw.length > 4_000_000)
			return providerError(
				"The hosted image request is too large. Use smaller reference images.",
				413,
			);
		const payload = payloadSchema.safeParse(JSON.parse(raw));
		if (!payload.success || !models.some(({ id }) => id === payload.data.model))
			return providerError("Choose an available image model.", 400);
		const {
			model,
			input,
			tools,
			generation_config,
			response_format,
			prompt,
			quality,
			background,
			output_format,
			size,
		} = payload.data;
		const body = openai
			? { model, prompt, n: 1, quality, background, output_format, size }
			: {
					model,
					input,
					tools,
					generation_config,
					response_format,
					store: false,
				};
		const response = await fetch(url, {
			method: "POST",
			headers: { ...auth, "Content-Type": "application/json" },
			body: JSON.stringify(body),
			cache: "no-store",
			redirect: "error",
			signal: AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]),
		});
		if (!response.ok) {
			await response.body?.cancel();
			return providerError(
				`${label} could not generate an image (HTTP ${response.status}). Check the key, model access and quota.`,
				502,
			);
		}
		const bytes = new TextEncoder().encode(
			JSON.stringify(scrubProviderJson(await response.json(), key)),
		);
		// Stream large image responses through the hosted function.
		let offset = 0;
		const stream = new ReadableStream<Uint8Array>({
			pull(controller) {
				if (offset >= bytes.length) {
					controller.close();
					return;
				}
				controller.enqueue(bytes.subarray(offset, offset + 65536));
				offset += 65536;
			},
		});
		return new Response(stream, {
			headers: {
				"Content-Type": "application/json",
				"Cache-Control": "no-store",
			},
		});
	} catch {
		return providerError(
			"Image generation failed. Check the image request and provider availability.",
			502,
		);
	}
}
