import type {
	Production,
	StoryScene,
	VoiceProvider,
} from "@/production/contract";
import { activeDraft } from "@/production/project-draft";
import { saveScenePrompt } from "./illustration-plan";
import { saveSpeechPerformance } from "./voiceover-plan";
import { narrationText } from "@/production/draft";
export function defaultScenePrompt(scene: StoryScene) {
	const prompt = `Create a single still illustration matching the supplied character reference and its visual style. Visual beat: ${scene.visual}. Setting: ${scene.setting}. Characters in this scene: ${scene.characters.join(", ") || "Only those described in the visual beat"}. Preserve reference identity and continuity; do not redesign the referenced character. Clear foreground composition, specific setting light, warm engaging mood. No text or lettering. Camera guidance for later editing: ${scene.motion}.`;
	if (prompt.length > 6000)
		throw new Error(
			"Scene direction exceeds the model prompt limit; prepare a concise scene prompt first.",
		);
	return prompt;
}
export function prepareBatchDraft(
	production: Production,
	sceneIds: string[],
	kind: "image" | "voice" | "both",
	voice: {
		provider: VoiceProvider;
		model: "gemini-3.8-flash-tts" | "gemini-3.8-flash-lite-tts";
		actor: string;
		style: string;
	},
) {
	const draft = activeDraft(production);
	if (!draft) throw new Error("Save a production draft first.");
	if (
		!sceneIds.length ||
		new Set(sceneIds).size !== sceneIds.length ||
		sceneIds.some((id) => !draft.scenes.some((scene) => scene.id === id))
	)
		throw new Error("Choose actual scenes from this draft.");
	let next = production;
	for (const scene of draft.scenes.filter((scene) =>
		sceneIds.includes(scene.id),
	)) {
		if (
			kind !== "voice" &&
			scene.media === "still" &&
			!scene.acceptedAssetId &&
			!scene.prompts.length &&
			production.series?.references.length
		)
			next = saveScenePrompt(next, {
				version: draft.version,
				sceneId: scene.id,
				text: defaultScenePrompt(scene),
				model: "nano-banana-pro",
			});
		if (
			kind !== "image" &&
			voice.provider === "gemini" &&
			draft.brief.audioMode !== "none" &&
			Boolean(narrationText(draft, scene.narrationSegmentIds).trim()) &&
			!scene.voiceover &&
			!scene.speechPerformance
		)
			next = saveSpeechPerformance(next, draft.version, scene.id, {
				provider: "gemini",
				model: voice.model,
				voice: voice.actor,
				style: voice.style,
				script: narrationText(draft, scene.narrationSegmentIds),
			});
	}
	return next;
}
