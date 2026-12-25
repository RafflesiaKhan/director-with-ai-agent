import { providerKey } from "@/settings/server-keys";
import { recordUsage } from "@/usage/ledger";
// Server-only: holds the ElevenLabs key and talks to the API.
const API = "https://api.elevenlabs.io";

export function elevenLabsKey() {
	return process.env.ELEVENLABS_API_KEY?.trim() || null;
}

export async function elevenLabsFetch(
	path: string,
	key: string,
	signal: AbortSignal,
	init: RequestInit = {},
) {
	const response = await fetch(`${API}${path}`, {
		...init,
		headers: { ...init.headers, "xi-api-key": key },
		redirect: "error",
		cache: "no-store",
		signal: AbortSignal.any([signal, AbortSignal.timeout(120_000)]),
	});
	if (response.ok) return response;
	const body = await response.json().catch(() => null);
	const detail = body?.detail;
	const rawReason =
		typeof detail?.message === "string"
			? detail.message
			: typeof detail === "string"
				? detail
				: "";
	const reason = rawReason.replaceAll(key, "[redacted]");
	throw new Error(
		response.status === 401
			? reason
				? `ElevenLabs rejected the API key: ${reason.slice(0, 300)}`
				: "ElevenLabs rejected the API key. Check ELEVENLABS_API_KEY."
			: `ElevenLabs could not complete the request (HTTP ${response.status}). ${reason.slice(0, 300)}`.trim(),
	);
}

export async function synthesizeSpeech({
	key,
	text,
	voiceId,
	modelId,
	speed,
	signal,
	timestamps = false,
}: {
	key: string;
	text: string;
	voiceId: string;
	modelId: string;
	speed: number;
	signal: AbortSignal;
	timestamps?: boolean;
}) {
	const response = await elevenLabsFetch(
		`/v1/text-to-speech/${encodeURIComponent(voiceId)}${timestamps ? "/with-timestamps" : ""}?output_format=mp3_44100_128`,
		key,
		signal,
		{
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				text,
				model_id: modelId,
				voice_settings: { speed },
			}),
		},
	);
	await recordUsage({
		provider: "elevenlabs",
		model: modelId,
		job: "voice",
		units: { characters: text.length },
	});
	return response;
}

export function elevenLabsError(message: string, status: number) {
	return Response.json(
		{ error: message },
		{ status, headers: { "Cache-Control": "no-store" } },
	);
}

export function elevenLabsAccess(request: Request) {
	return providerKey(request, "elevenlabs");
}

/** Times the words of a known script in existing audio (ElevenLabs forced alignment). */
export function forcedAlignment({
	key,
	audio,
	text,
	signal,
}: {
	key: string;
	audio: File;
	text: string;
	signal: AbortSignal;
}) {
	const form = new FormData();
	form.set("file", audio);
	form.set("text", text);
	return elevenLabsFetch("/v1/forced-alignment", key, signal, {
		method: "POST",
		body: form,
	});
}
