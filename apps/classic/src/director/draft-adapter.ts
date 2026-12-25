import type { Production } from "@/production/contract";
import { activeDraft, saveDraftVersion } from "@/production/project-draft";
import { editorToolSchemas, type Placeholder } from "./editor-tool-contract";

type AgentDraft = NonNullable<ReturnType<typeof activeDraft>>;

/**
 * The draft as the agent sees it. The pass record lists every created id and is large, so it
 * is replaced by its counts, beside the plan so the plan keeps its strict shape.
 */
export function draftForAgent(draft: AgentDraft | undefined) {
	if (!draft) return null;
	const { editPlan } = draft;
	if (!editPlan?.applied) return draft;
	const { applied, ...plan } = editPlan;
	return {
		...draft,
		editPlan: plan,
		editPlanApplied: {
			clips: applied.elements.length,
			tracks: applied.trackIds.length,
			keyframes: applied.keyframes.length,
		},
	};
}

export function createDraftAdapter(host: {
	read: () => Production | undefined;
	save: (production: Production) => void;
	place: (scenes: Placeholder[], production: Production) => unknown;
}) {
	return (name: string, args: unknown) => {
		const production = host.read();
		const draft = activeDraft(production);
		if (name === "read_draft") {
			editorToolSchemas.read_draft.parse(args);
			return {
				draft: draftForAgent(draft),
				timing: "Estimates only; no generated speech or media.",
			};
		}
		if (name === "save_draft") {
			const next = saveDraftVersion(
				production,
				editorToolSchemas.save_draft.parse(args),
			);
			host.save(next);
			return {
				draft: draftForAgent(activeDraft(next)),
				saved: true,
				timelineChanged: false,
			};
		}
		if (name === "place_draft") {
			const { version } = editorToolSchemas.place_draft.parse(args);
			if (!draft || !production || draft.version !== version)
				throw new Error(
					"The saved draft version changed or is missing. Read the draft before placement.",
				);
			if (
				draft.scenes.some(
					(scene) => scene.elementId || scene.status !== "planned",
				)
			)
				throw new Error(
					"This draft already has placed or generated work. Inspect it; nothing was repeated.",
				);
			const { scenes } = editorToolSchemas.create_scenes.parse({
				scenes: draft.scenes.map((scene, index) => ({
					name: scene.name ?? `Scene ${index + 1}`,
					seconds: scene.estimatedSeconds,
					storySceneId: scene.id,
				})),
			});
			return host.place(scenes, production);
		}
		throw new Error("Unknown draft tool.");
	};
}
