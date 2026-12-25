import { findTrackInSceneTracks } from "@/timeline/track-element-update";
import type {
	ElementRef,
	SceneTracks,
	TimelineElement,
} from "@/timeline/types";

export type ColourTarget = "fill" | "stroke";

export function buildColourUpdates({
	tracks,
	selected,
	target,
	colour,
}: {
	tracks: SceneTracks;
	selected: ElementRef[];
	target: ColourTarget;
	colour: string;
}) {
	const updates: {
		trackId: string;
		elementId: string;
		patch: Partial<TimelineElement>;
	}[] = [];
	let skipped = 0;
	if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(colour))
		throw new Error("Invalid colour");
	const seen = new Set<string>();
	for (const ref of selected) {
		const key = JSON.stringify([ref.trackId, ref.elementId]);
		if (seen.has(key)) continue;
		seen.add(key);
		const element = findTrackInSceneTracks({
			tracks,
			trackId: ref.trackId,
		})?.elements.find((item) => item.id === ref.elementId);
		const path = element?.type === "graphic" ? `params.${target}` : "color";
		if (
			!element ||
			(element.type !== "graphic" &&
				!(target === "fill" && element.type === "text")) ||
			element.animations?.bindings[path]
		) {
			skipped++;
			continue;
		}
		if (element.type === "graphic") {
			if (element.params[target] === colour) continue;
			updates.push({
				...ref,
				patch: { params: { ...element.params, [target]: colour } },
			});
		} else if (element.type === "text" && element.color !== colour) {
			updates.push({ ...ref, patch: { color: colour } });
		}
	}
	return { updates, skipped };
}
