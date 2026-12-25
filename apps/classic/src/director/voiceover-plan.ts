import { VOICE_STUDIO_MAX_TEXT } from "@/ai-voice/voice-studio";
import { GEMINI_VOICES } from "@/ai-voice/gemini-tts";
import {
	speechPerformanceSchema,
	type SpeechPerformance,
} from "@/production/contract";
import type {
	Production,
	SceneVoiceover,
	WordTiming,
} from "@/production/contract";
import { narrationText, validateDraft } from "@/production/draft";
import { activeDraft } from "@/production/project-draft";

export function sceneSpeech(
	production: Production | undefined,
	version: number,
	sceneId: string,
) {
	const draft = activeDraft(production);
	if (!production || !draft || draft.version !== version)
		throw new Error("The draft version changed.");
	const scene = draft.scenes.find((item) => item.id === sceneId);
	if (!scene?.elementId)
		throw new Error("Place this scene in the timeline first.");
	if (draft.brief.audioMode === "none")
		throw new Error("This draft has no spoken audio.");
	const checked = validateDraft(draft);
	if (!checked.ok) throw new Error(checked.problems.join(" "));
	const segments = scene.narrationSegmentIds.map((id) =>
		draft.narration.find((item) => item.id === id),
	);
	if (!segments.length || segments.some((item) => !item))
		throw new Error("This scene has missing narration.");
	if (
		new Set(
			segments.filter((item) => item?.text.trim()).map((item) => item?.speaker),
		).size !== 1
	)
		throw new Error(
			"This first voiceover adapter supports one speaker per scene.",
		);
	const text = narrationText(draft, scene.narrationSegmentIds).trim();
	if (!text || text.length > VOICE_STUDIO_MAX_TEXT)
		throw new Error("Narration must contain 1–4096 spoken characters.");
	return { production, draft, scene, text };
}

/** Seconds the measured voiceover runs past its scene. Longer speech is still placed in full; the creator adjusts scene lengths while editing. */
export function voiceoverOverflow(seconds: number, sceneSeconds: number) {
	if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 600)
		throw new Error(
			"The audio must have a measured duration of up to 600 seconds.",
		);
	return Math.max(0, seconds - sceneSeconds);
}

export function linkedVoiceover(
	production: Production,
	version: number,
	sceneId: string,
	voiceover: SceneVoiceover,
): Production {
	const plan = sceneSpeech(production, version, sceneId);
	if (plan.scene.voiceover)
		throw new Error(
			"This scene already has a voiceover; existing audio was preserved.",
		);
	if (
		plan.text !== voiceover.text ||
		JSON.stringify(plan.scene.narrationSegmentIds) !==
			JSON.stringify(voiceover.segmentIds)
	)
		throw new Error(
			"The narration changed. Generate speech from the current saved narration.",
		);
	// Gemini always speaks a performance; ElevenLabs only when a tagged script was used.
	if (voiceover.provider === "gemini" || voiceover.performance) {
		if (
			!voiceover.performance ||
			JSON.stringify(voiceover.performance) !==
				JSON.stringify(plan.scene.speechPerformance)
		)
			throw new Error("The saved speech performance changed.");
		validatePerformance(plan.text, voiceover.performance);
	}
	return {
		...production,
		drafts: production.drafts.map((draft) =>
			draft.version === version
				? {
						...draft,
						scenes: draft.scenes.map((scene) =>
							scene.id === sceneId ? { ...scene, voiceover } : scene,
						),
					}
				: draft,
		),
	};
}

/** Adds word timings to a scene's existing voiceover; nothing else changes. */
export function voiceoverWithWords(
	production: Production,
	version: number,
	sceneId: string,
	words: WordTiming[],
): Production {
	const scene = production.drafts
		.find((draft) => draft.version === version)
		?.scenes.find((item) => item.id === sceneId);
	const voiceover = scene?.voiceover;
	if (!voiceover) throw new Error("This scene has no voiceover to time.");
	// A small tolerance: alignment may end a fraction after the measured audio.
	if (words.some((word) => word.end > voiceover.seconds + 0.5))
		throw new Error("The word timings are longer than the voiceover.");
	return {
		...production,
		drafts: production.drafts.map((draft) =>
			draft.version === version
				? {
						...draft,
						scenes: draft.scenes.map((item) =>
							item.id === sceneId
								? { ...item, voiceover: { ...voiceover, words } }
								: item,
						),
					}
				: draft,
		),
	};
}

export function validatePerformance(
	text: string,
	performance: SpeechPerformance,
) {
	const parsed = speechPerformanceSchema.parse(performance);
	if (parsed.provider === "elevenlabs") {
		if (/<[^>]*>/.test(parsed.script))
			throw new Error(
				"ElevenLabs v3/v4 ignore SSML; use [audio tags] such as [short pause].",
			);
		// Delivery may change punctuation and capitals; the spoken words must not change.
		const words = (value: string) =>
			value
				.replace(/\[[^\]\n]{1,200}\]/g, " ")
				.toLowerCase()
				.replace(/[^\p{L}\p{N}']+/gu, " ")
				.trim();
		if (words(parsed.script) !== words(text))
			throw new Error(
				"The performance script must keep the saved narration's words in order; only [audio tags], punctuation and capitals may change.",
			);
		return parsed;
	}
	if (!(GEMINI_VOICES as readonly string[]).includes(parsed.voice))
		throw new Error("Select a supported Gemini voice actor.");
	const clean = parsed.script.replace(
		/<(short pause|long pause|sigh|laugh)>/g,
		" ",
	);
	if (/[<>]/.test(clean))
		throw new Error(
			"Only verified Gemini expression cues are supported: short pause, long pause, sigh and laugh.",
		);
	const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
	if (normalize(clean) !== normalize(text))
		throw new Error(
			"The performance script must preserve the saved narration's words; only expression cues may be added.",
		);
	return parsed;
}
export function saveSpeechPerformance(
	production: Production | undefined,
	version: number,
	sceneId: string,
	performance: SpeechPerformance,
): Production {
	const draft = activeDraft(production),
		scene = draft?.scenes.find((item) => item.id === sceneId);
	if (!production || !draft || draft.version !== version || !scene)
		throw new Error("The draft or scene changed.");
	if (scene.voiceover)
		throw new Error(
			"This scene already has audio. Existing speech was preserved.",
		);
	const checked = validateDraft(draft);
	if (!checked.ok) throw new Error(checked.problems.join(" "));
	const parsed = validatePerformance(
		narrationText(draft, scene.narrationSegmentIds),
		performance,
	);
	return {
		...production,
		drafts: production.drafts.map((item) =>
			item.version === version
				? {
						...item,
						scenes: item.scenes.map((item) =>
							item.id === sceneId
								? { ...item, speechPerformance: parsed }
								: item,
						),
					}
				: item,
		),
	};
}
