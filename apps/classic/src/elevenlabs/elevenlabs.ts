import { providerFetch } from "@/settings/browser-keys";
import { z } from "zod";

export const ELEVENLABS_MAX_TEXT = 5000;
export const ELEVENLABS_SPEED = { min: 0.7, max: 1.2, default: 1 } as const;

export const elevenLabsSpeechSchema = z
	.object({
		text: z.string().trim().min(1).max(ELEVENLABS_MAX_TEXT),
		voiceId: z.string().regex(/^[A-Za-z0-9]{1,64}$/),
		modelId: z.string().regex(/^[a-z0-9_.-]{1,64}$/),
		speed: z.number().min(ELEVENLABS_SPEED.min).max(ELEVENLABS_SPEED.max),
		// Ask for word timings too: the response is JSON instead of MP3.
		timestamps: z.boolean().optional(),
	})
	.strict();
export type ElevenLabsSpeech = z.infer<typeof elevenLabsSpeechSchema>;

export interface ElevenLabsOptions {
	models: {
		id: string;
		name: string;
		description: string;
		maxChars: number;
	}[];
	voices: {
		id: string;
		name: string;
		category: string;
		description: string;
		labels: Record<string, string>;
		previewUrl: string | null;
	}[];
}

// Narration quality first, then the stable long-form model.
const PREFERRED_MODELS = ["eleven_v4", "eleven_multilingual_v2", "eleven_v3"];

export function defaultElevenLabsModel(models: ElevenLabsOptions["models"]) {
	return (
		PREFERRED_MODELS.find((id) => models.some((model) => model.id === id)) ??
		models[0]?.id ??
		""
	);
}

// Eleven v3 and v4 take bracketed delivery tags and ignore SSML breaks; the
// v2 and Flash models are the reverse.
export function usesAudioTags(modelId: string) {
	return /^eleven_v[34]/.test(modelId);
}

// From ElevenLabs' prompting guides, checked 2026-11-14.
export function narrationTips(modelId: string) {
	return [
		"Write for the ear: short sentences, one idea each, with normal punctuation to set the rhythm.",
		"Spell out what could be misread: “forty-two dollars and fifty cents”, “Doctor Lee”, “January first”.",
		"Use an ellipsis (…) for a weighted pause and CAPITALS for emphasis on a single word.",
		...(usesAudioTags(modelId)
			? [
					"Direct the delivery with a short bracketed tag before a passage, such as [quiet, reflective] or [excited]. Tags are not spoken.",
					"For a pause write [short pause] or [long pause]. This model ignores <break> tags.",
					"Keep tags to voice delivery that suits the chosen voice. Sound-effect tags like [applause] are generated as sounds.",
				]
			: [
					'For an exact pause write <break time="1.0s" /> (up to 3 seconds). Use only a few; many can cause artifacts.',
					"This model reads bracketed cues aloud, so set the mood through the wording instead of tags.",
				]),
		"Generate more than once when a name or tone matters, and keep the best take.",
	];
}

export async function elevenLabsRequest(init?: RequestInit) {
	const response = await providerFetch("/api/elevenlabs", "elevenlabs", init);
	if (!response.ok) {
		const problem = await response.json().catch(() => null);
		throw new Error(
			problem?.error ?? `ElevenLabs request failed (HTTP ${response.status}).`,
		);
	}
	return response;
}
