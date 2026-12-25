import { localProviderRequest, providerKey } from "@/settings/server-keys";
import { z } from "zod";
import { recordUsage } from "@/usage/ledger";
import { replyTokens } from "@/usage/usage";
import {
	GEMINI_TTS_MODELS,
	GEMINI_VOICES,
	generateSpeech,
	MAX_TEXT_LENGTH,
} from "@/ai-voice/gemini-tts";

const inputSchema = z
	.object({
		text: z.string().trim().min(1).max(MAX_TEXT_LENGTH),
		model: z.enum([GEMINI_TTS_MODELS[0].id, GEMINI_TTS_MODELS[1].id]),
		voice: z.enum(GEMINI_VOICES),
		style: z.string().trim().max(2000).optional(),
	})
	.strict();
const failure = (error: string, status: number) =>
	Response.json(
		{ error },
		{ status, headers: { "Cache-Control": "no-store" } },
	);
export async function GET(request: Request) {
	const { key, refused } = providerKey(request, "gemini");
	if (refused && (refused.status !== 503 || !localProviderRequest(request)))
		return refused;
	return Response.json(
		{ configured: Boolean(key) },
		{ headers: { "Cache-Control": "no-store" } },
	);
}
export async function POST(request: Request) {
	const { key: apiKey, refused } = providerKey(request, "gemini");
	if (refused) return refused;
	if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
		return failure("Expected a JSON narration request.", 415);
	const input = inputSchema.safeParse(await request.json().catch(() => null));
	if (!input.success)
		return failure(
			"Choose a supported Gemini TTS model/voice and valid narration/style.",
			400,
		);
	try {
		let tokens: ReturnType<typeof replyTokens> = null;
		const audio = await generateSpeech({
			...input.data,
			apiKey,
			signal: request.signal,
			onReply: (reply) => {
				tokens = replyTokens(reply);
			},
		});
		await recordUsage({
			provider: "gemini",
			model: input.data.model,
			job: "voice",
			units: { characters: input.data.text.length, ...(tokens ?? {}) },
		});
		return new Response(audio, {
			headers: {
				"Content-Type": "audio/wav",
				"Cache-Control": "no-store",
				"X-Content-Type-Options": "nosniff",
			},
		});
	} catch {
		return failure(
			"Gemini speech generation failed. Check model access, key, quota and provider status before another request. Nothing was retried automatically.",
			502,
		);
	}
}
