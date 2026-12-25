import type { Production } from "@/production/contract";
import { activeDraft } from "@/production/project-draft";
import {
	compileGuideline,
	type Pacing,
	type projectReferences,
} from "@/brand-guidelines/schema";
import { seedGuidelines } from "@/brand-guidelines/seeds";
import { humanPerspectiveSeries, popySeries } from "@/production/series";
import type { ChannelEditStyle } from "@/editing/edit-style";

export type GuidelineSnapshot = {
	id: string;
	revision: number;
	channelName: string;
	brief: string;
	imageGuidance: string;
	openartProjectId?: string;
	voice?: { provider?: string; model?: string; voiceId?: string };
	pacing?: Pacing;
	/** Styles with an Editing section, the default style first. */
	editStyles?: ChannelEditStyle[];
};

function seriesDefinition(id: string, snapshot?: GuidelineSnapshot) {
	if (snapshot)
		return {
			id: snapshot.id,
			revision: snapshot.revision,
			name: snapshot.channelName,
			world: "",
			characters: [],
			direction: snapshot.brief,
			brief: snapshot.brief,
			imageGuidance: snapshot.imageGuidance,
		};
	const guideline = seedGuidelines[id as keyof typeof seedGuidelines];
	if (!guideline)
		return id === "human-perspective" ? humanPerspectiveSeries : popySeries;
	return {
		id: guideline.id,
		revision: guideline.revision,
		name: guideline.identity.channelName,
		world: guideline.visualIdentity?.backgrounds ?? "",
		characters:
			guideline.visualIdentity?.recurringCharacters.map((character) => ({
				name: character.name,
				role: character.canon ?? character.characterLock ?? "",
			})) ?? [],
		direction: compileGuideline(guideline),
		brief: compileGuideline(guideline),
	};
}
import { editorToolSchemas } from "./editor-tool-contract";

export function readSeries(production: Production | undefined) {
	const style = production?.videoStyle;
	return {
		...seriesOnly(production),
		...(style && {
			videoStyle: {
				name: style.name,
				card: `/style-library/${style.source}/${style.slug}`,
				note: "This video's library style; it leads image prompts. The guideline is unchanged.",
			},
		}),
	};
}
function seriesOnly(production: Production | undefined) {
	return production?.series
		? {
				series: {
					...seriesDefinition(
						production.series.id,
						production.series.guidelineSnapshot,
					),
					...production.series,
				},
			}
		: { series: null };
}
export function selectSeries(
	production: Production | undefined,
	id: string = "popy",
	snapshot?: GuidelineSnapshot,
	guidelineReferences: ReturnType<typeof projectReferences> = [],
): Production {
	const existing = production?.series;
	return {
		...(production ?? { drafts: [], activeVersion: 1, jobs: [] }),
		series: {
			...(existing ?? {
				references: [],
				usedFables: [],
			}),
			id: snapshot?.id ?? id,
			revision:
				snapshot?.revision ??
				seedGuidelines[id as keyof typeof seedGuidelines]?.revision ??
				1,
			guidelineSnapshot: snapshot,
			references:
				existing?.id === (snapshot?.id ?? id) && existing.references.length
					? existing.references
					: guidelineReferences,
		},
	};
}
export function saveScenePrompt(
	production: Production | undefined,
	raw: unknown,
): Production {
	const input = editorToolSchemas.save_scene_prompt.parse(raw),
		draft = activeDraft(production);
	if (!production || !draft || draft.version !== input.version)
		throw new Error(
			"Read the current draft version before preparing an illustration.",
		);
	const scene = draft.scenes.find((scene) => scene.id === input.sceneId);
	if (!scene) throw new Error("The scene is not in this draft.");
	if (scene.prompts.length >= 20)
		throw new Error(
			"This scene has 20 prompt versions; no history was deleted.",
		);
	const prompt = {
		id: crypto.randomUUID(),
		text: input.text,
		guidance: illustrationGuidance(production),
		provider: "openart",
		model: input.model,
		createdAt: new Date().toISOString(),
		referenceIds: production.series?.references.map((ref) => ref.id) ?? [],
	};
	return {
		...production,
		drafts: production.drafts.map((item) =>
			item.version === draft.version
				? {
						...item,
						scenes: item.scenes.map((item) =>
							item.id === scene.id
								? { ...item, prompts: [...item.prompts, prompt] }
								: item,
						),
					}
				: item,
		),
	};
}
export function imagePlacement(
	production: Production | undefined,
	raw: unknown,
) {
	const input = editorToolSchemas.place_scene_image.parse(raw),
		draft = activeDraft(production);
	if (!production || !draft || draft.version !== input.version)
		throw new Error("The draft version changed.");
	const scene = draft.scenes.find((scene) => scene.id === input.sceneId);
	if (!scene?.elementId || scene.acceptedAssetId || scene.status !== "placed")
		throw new Error(
			"Place this scene's empty placeholder first; existing images are preserved.",
		);
	if (!scene.prompts.some((prompt) => prompt.id === input.promptId))
		throw new Error("The illustration prompt is missing.");
	return { input, scene, production };
}
export function linkedImage(
	production: Production,
	sceneId: string,
	mediaId: string,
	elementId: string,
): Production {
	return {
		...production,
		drafts: production.drafts.map((draft) =>
			draft.version === production.activeVersion
				? {
						...draft,
						scenes: draft.scenes.map((scene) =>
							scene.id === sceneId
								? {
										...scene,
										elementId,
										acceptedAssetId: mediaId,
										candidateAssetIds: [
											...new Set([...scene.candidateAssetIds, mediaId]),
										],
										status: "accepted" as const,
									}
								: scene,
						),
					}
				: draft,
		),
	};
}

/** Image guidance for this video: its library style (if chosen) leads, then the channel guideline. */
export function illustrationGuidance(production: Production | undefined) {
	const channel = production?.series?.guidelineSnapshot?.imageGuidance ?? "";
	const style = production?.videoStyle;
	if (!style) return channel || undefined;
	return [
		`Style for this video (${style.name}): ${style.visualPromptFragments.join("; ")}.`,
		`Avoid: ${style.negativeConstraints.join("; ")}.`,
		channel &&
			`Channel guidance (keep its characters and references; where its look differs, follow the style for this video): ${channel}`,
	]
		.filter(Boolean)
		.join("\n")
		.slice(0, 12000);
}
