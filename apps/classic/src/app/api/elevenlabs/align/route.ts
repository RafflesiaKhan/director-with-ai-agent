import { localProviderRequest } from "@/settings/server-keys";
import { ELEVENLABS_MAX_TEXT } from "@/elevenlabs/elevenlabs";
import {
	elevenLabsAccess,
	elevenLabsError,
	forcedAlignment,
} from "@/elevenlabs/server";
import {
	forcedAlignmentSchema,
	forcedAlignmentToWords,
} from "@/elevenlabs/word-timings";

const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

/** Word timings for existing audio whose script is known. */
export async function POST(request: Request) {
	const { key, refused } = elevenLabsAccess(request);
	if (refused) return refused;
	const form = await request.formData().catch(() => null);
	const audio = form?.get("file");
	const text = String(form?.get("text") ?? "").trim();
	if (
		!localProviderRequest(request) &&
		audio instanceof File &&
		audio.size > 4_000_000
	)
		return elevenLabsError(
			"Hosted word timing accepts audio files up to 4 MB. Use the local app for larger files.",
			413,
		);
	if (
		!(audio instanceof File) ||
		audio.size === 0 ||
		audio.size > MAX_AUDIO_BYTES ||
		!audio.type.startsWith("audio/") ||
		!text ||
		text.length > ELEVENLABS_MAX_TEXT
	)
		return elevenLabsError("Send one audio file and its script.", 400);
	try {
		const response = await forcedAlignment({
			key,
			audio,
			text,
			signal: request.signal,
		});
		const words = forcedAlignmentToWords(
			forcedAlignmentSchema.parse(await response.json()),
		);
		return Response.json(
			{ words },
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch (cause) {
		return elevenLabsError(
			localProviderRequest(request) && cause instanceof Error
				? cause.message
				: "ElevenLabs could not complete the request. Check your key, permissions or quota.",
			502,
		);
	}
}
