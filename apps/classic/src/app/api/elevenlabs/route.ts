import {
	localProviderRequest,
	scrubProviderJson,
} from "@/settings/server-keys";
import {
	type ElevenLabsOptions,
	elevenLabsSpeechSchema,
} from "@/elevenlabs/elevenlabs";
import {
	elevenLabsAccess as access,
	elevenLabsError as error,
	elevenLabsFetch,
	synthesizeSpeech,
} from "@/elevenlabs/server";
import {
	alignmentToWords,
	elevenLabsAlignmentSchema,
} from "@/elevenlabs/word-timings";
import { z } from "zod";

const timestampedSpeechSchema = z.object({
	audio_base64: z.string().min(1),
	alignment: elevenLabsAlignmentSchema,
});

export async function GET(request: Request) {
	const { key, refused } = access(request);
	if (refused) return refused;
	try {
		const [models, voices] = await Promise.all([
			elevenLabsFetch("/v1/models", key, request.signal).then((r) => r.json()),
			elevenLabsFetch("/v2/voices?page_size=100", key, request.signal).then(
				(r) => r.json(),
			),
		]);
		const options: ElevenLabsOptions = {
			models: (Array.isArray(models) ? models : [])
				.filter((model) => model?.can_do_text_to_speech && model.model_id)
				.map((model) => ({
					id: String(model.model_id),
					name: String(model.name ?? model.model_id),
					description: String(model.description ?? ""),
					maxChars: Number(model.maximum_text_length_per_request) || 0,
				})),
			voices: (Array.isArray(voices?.voices) ? voices.voices : [])
				.filter((voice: { voice_id?: unknown }) => voice?.voice_id)
				.map((voice: Record<string, unknown>) => ({
					id: String(voice.voice_id),
					name: String(voice.name ?? voice.voice_id),
					category: String(voice.category ?? ""),
					description: String(voice.description ?? ""),
					// Voice owners label inconsistently ("Use Case" and "use_case").
					labels: Object.fromEntries(
						Object.entries((voice.labels ?? {}) as Record<string, unknown>).map(
							([label, value]) => [
								label.toLowerCase().replaceAll(" ", "_"),
								String(value),
							],
						),
					),
					previewUrl:
						typeof voice.preview_url === "string" ? voice.preview_url : null,
				})),
		};
		return Response.json(
			localProviderRequest(request) ? options : scrubProviderJson(options, key),
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch (cause) {
		return error(
			localProviderRequest(request) && cause instanceof Error
				? cause.message
				: "ElevenLabs could not complete the request. Check your key, permissions or quota.",
			502,
		);
	}
}

export async function POST(request: Request) {
	const { key, refused } = access(request);
	if (refused) return refused;
	const input = elevenLabsSpeechSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!input.success) return error("The voiceover request is invalid.", 400);
	const { text, voiceId, modelId, speed, timestamps } = input.data;
	try {
		const audio = await synthesizeSpeech({
			key,
			text,
			voiceId,
			modelId,
			speed,
			signal: request.signal,
			timestamps,
		});
		if (timestamps) {
			const body = timestampedSpeechSchema.parse(await audio.json());
			return Response.json(
				{
					audioBase64: body.audio_base64,
					words: alignmentToWords(body.alignment),
				},
				{ headers: { "Cache-Control": "no-store" } },
			);
		}
		return new Response(audio.body, {
			headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" },
		});
	} catch (cause) {
		return error(
			localProviderRequest(request) && cause instanceof Error
				? cause.message
				: "ElevenLabs could not complete the request. Check your key, permissions or quota.",
			502,
		);
	}
}
