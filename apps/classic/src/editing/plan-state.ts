import type { Production, ProductionDraft } from "@/production/contract";
import type { SceneTracks, TimelineElement } from "@/timeline/types";
import type { AppliedEdits, Edit, EditPlan } from "./contract";

/** The production with that draft's edit plan replaced. */
export function withEditPlan(
	production: Production,
	version: number,
	plan: EditPlan,
): Production {
	return {
		...production,
		drafts: production.drafts.map((draft) =>
			draft.version === version ? { ...draft, editPlan: plan } : draft,
		),
	};
}

/** The plan with one edit turned on or off; every other edit is kept as it is. */
export function withEditEnabled(
	plan: EditPlan,
	editId: string,
	enabled: boolean,
): EditPlan {
	return {
		...plan,
		edits: plan.edits.map((edit) =>
			edit.id === editId ? { ...edit, enabled } : edit,
		),
	};
}

/** An Edit plan panel row; a music row names the track and licence it imports. */
export function editRowLabel(edit: Edit, sceneName: string) {
	const where = edit.music
		? `${edit.music.title} (${edit.music.license})`
		: sceneName;
	return `${edit.kind} · ${where} · ${edit.why}`;
}

/** That draft as it is in the live production; it must still have an edit plan. */
export function liveDraft(
	production: Production,
	version: number,
): ProductionDraft {
	const draft = production.drafts.find((item) => item.version === version);
	if (!draft?.editPlan)
		throw new Error("There is no edit plan for this draft.");
	return draft;
}

/**
 * What a re-apply removes of the previous pass: only what still exists, no keyframes on
 * clips being deleted, and no track that would still hold a clip the pass did not create.
 * `restore` is the creator's keyframes the pass's transitions replaced, on clips that remain.
 */
export function removalOf(applied: AppliedEdits, tracks: SceneTracks) {
	const all = [...tracks.overlay, tracks.main, ...tracks.audio];
	/** The element wherever it now is, since the user may have moved it to another track. */
	const locate = (elementId: string) => {
		for (const track of all) {
			const element = (track.elements as readonly TimelineElement[]).find(
				(each) => each.id === elementId,
			);
			if (element) return { trackId: track.id, element };
		}
		return undefined;
	};
	const key = (trackId: string, elementId: string) => `${trackId}:${elementId}`;

	const elements = applied.elements.flatMap((item) => {
		const found = locate(item.elementId);
		return found ? [{ trackId: found.trackId, elementId: item.elementId }] : [];
	});
	const deleted = new Set(
		elements.map((item) => key(item.trackId, item.elementId)),
	);
	const keyframes = applied.keyframes.flatMap((item) => {
		const found = locate(item.elementId);
		if (!found || deleted.has(key(found.trackId, item.elementId))) return [];
		const channels = found.element.animations?.channels;
		const exists = Object.values(channels ?? {}).some((channel) =>
			channel?.keys.some((each) => each.id === item.keyframeId),
		);
		return exists ? [{ ...item, trackId: found.trackId }] : [];
	});
	const trackIds = applied.trackIds.filter((trackId) => {
		const track = all.find((each) => each.id === trackId);
		return track?.elements.every((element) =>
			deleted.has(key(trackId, element.id)),
		);
	});
	const restore = applied.replaced.flatMap((item) => {
		const found = locate(item.elementId);
		if (!found || deleted.has(key(found.trackId, item.elementId))) return [];
		return [{ ...item, trackId: found.trackId }];
	});
	return { elements, keyframes, trackIds, restore };
}
