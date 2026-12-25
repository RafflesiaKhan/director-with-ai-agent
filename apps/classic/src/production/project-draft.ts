import { z } from "zod";
import {
	briefSchema,
	productionDraftSchema,
	productionSchema,
	type Production,
	type ProductionDraft,
} from "./contract";
import { validateDraft } from "./draft";

const text = z.string().trim();
export const draftInputSchema = z
	.object({
		expectedVersion: z.number().int().positive().nullable(),
		brief: z
			.object({
				topic: text.min(1).max(300),
				audience: text.max(300),
				intent: text.max(300),
				targetSeconds: z.number().positive().max(3600),
				language: text.min(1).max(100),
				ratio: text.min(1).max(30),
				audioMode: briefSchema.shape.audioMode,
			})
			.strict(),
		arc: text.max(2000),
		scenes: z
			.array(
				z
					.object({
						id: z.string().min(1).max(100).nullable(),
						name: text.min(1).max(100),
						narration: text.max(3000),
						speaker: text.min(1).max(100),
						visual: text.min(1).max(2000),
						setting: text.max(500),
						characters: z.array(text.min(1).max(100)).max(12),
						media: z.enum([
							"still",
							"motion-clip",
							"stock",
							"upload",
							"html-graphic",
						]),
						motion: text.max(500),
						seconds: z.number().min(0.1).max(600),
					})
					.strict(),
			)
			.min(1)
			.max(40),
		notes: text.max(2000),
	})
	.strict();
export type DraftInput = z.infer<typeof draftInputSchema>;

export function activeDraft(
	production: Production | undefined,
): ProductionDraft | undefined {
	if (
		!production ||
		(production.drafts.length === 0 && production.activeVersion === 1)
	)
		return undefined;
	const draft = production.drafts.find(
		(item) => item.version === production.activeVersion,
	);
	if (!draft)
		throw new Error(
			"The active production draft is missing. Existing data was left unchanged.",
		);
	return draft;
}

export function saveDraftVersion(
	previous: Production | undefined,
	raw: DraftInput,
): Production {
	const input = draftInputSchema.parse(raw);
	const current = activeDraft(previous);
	if (input.expectedVersion !== (current?.version ?? null))
		throw new Error(
			"The draft version changed. Read the current draft before saving another version.",
		);
	if (previous && previous.drafts.length >= 20)
		throw new Error(
			"This project has 20 draft versions. No history was deleted; review the project before adding more.",
		);
	if (
		current?.scenes.some(
			(scene) =>
				scene.elementId ||
				scene.acceptedAssetId ||
				scene.candidateAssetIds.length,
		)
	)
		throw new Error(
			"This draft already has linked clips or assets. Draft reconciliation is not available yet; existing work was left unchanged.",
		);
	const seen = new Set<string>();
	const scenes = input.scenes.map((item) => {
		const prior = item.id
			? current?.scenes.find((scene) => scene.id === item.id)
			: undefined;
		if (item.id && !prior)
			throw new Error(
				"A supplied scene ID does not belong to the active draft. Use null for a new scene.",
			);
		const id = prior?.id ?? crypto.randomUUID();
		if (seen.has(id))
			throw new Error("The draft contains a duplicate scene ID.");
		seen.add(id);
		return {
			id,
			name: item.name,
			revision: (prior?.revision ?? 0) + 1,
			narrationSegmentIds: [`narration-${id}`],
			visual: item.visual,
			setting: item.setting,
			characters: item.characters,
			media: item.media,
			motion: item.motion,
			estimatedSeconds: item.seconds,
			timingSource: "estimated" as const,
			status: "planned" as const,
		};
	});
	const draft = productionDraftSchema.parse({
		...(previous?.series
			? {
					seriesRef: {
						id: previous.series.id,
						revision: previous.series.revision,
					},
				}
			: {}),
		version:
			Math.max(0, ...(previous?.drafts.map((item) => item.version) ?? [])) + 1,
		brief: input.brief,
		arc: input.arc,
		scenes,
		narration: scenes.map((scene, index) => ({
			id: scene.narrationSegmentIds[0],
			speaker: input.scenes[index].speaker,
			text: input.scenes[index].narration,
		})),
		notes: input.notes,
	});
	const checked = validateDraft(draft);
	if (!checked.ok) throw new Error(checked.problems.join(" ").slice(0, 950));
	return productionSchema.parse({
		...previous,
		drafts: [...(previous?.drafts ?? []), draft],
		activeVersion: draft.version,
		jobs: previous?.jobs ?? [],
	});
}

export function placedDraft(
	production: Production,
	version: number,
	links: { storySceneId: string; elementId: string }[],
): Production {
	const draft = activeDraft(production);
	if (draft?.version !== version)
		throw new Error("The active draft changed before placement.");
	if (
		links.length !== draft.scenes.length ||
		new Set(links.map((link) => link.storySceneId)).size !== links.length ||
		new Set(links.map((link) => link.elementId)).size !== links.length
	)
		throw new Error("Placement links do not match the draft.");
	const scenes = draft.scenes.map((scene) => {
		const link = links.find((link) => link.storySceneId === scene.id);
		if (!link) throw new Error("Missing scene placement link.");
		return { ...scene, elementId: link.elementId, status: "placed" as const };
	});
	return {
		...production,
		drafts: production.drafts.map((item) =>
			item.version === version ? { ...item, scenes } : item,
		),
	};
}
