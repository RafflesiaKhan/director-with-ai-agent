import type { Pacing } from "@/brand-guidelines/schema";
import type { Production, Shot, StoryScene, WordTiming } from "./contract";
import { withScene } from "./shots";

const round = (value: number) => Math.round(value * 1000) / 1000;

/**
 * Timeline seconds for each shot. `audioStart` is where the scene's voiceover audio
 * begins on the timeline (clip start minus any trim); the first shot covers the
 * lead-in from `sceneStart` and the last runs to `sceneEnd`.
 */
export function shotSpans({
	shots,
	words,
	audioStart,
	sceneStart,
	sceneEnd,
}: {
	shots: Shot[];
	words: WordTiming[];
	audioStart: number;
	sceneStart: number;
	sceneEnd: number;
}) {
	const starts = shots.map((shot, index) =>
		index === 0 ? sceneStart : audioStart + words[shot.firstWord].start,
	);
	return shots.map((shot, index) => {
		const start = round(Math.max(sceneStart, starts[index]));
		const end = round(Math.min(sceneEnd, starts[index + 1] ?? sceneEnd));
		if (end - start < 0.05)
			throw new Error(`${shot.id} would be on screen for no time.`);
		return { shotId: shot.id, start, end };
	});
}

/**
 * Whether a scene's shots can be placed, and why not. With `timelineIds`, a shot
 * whose clip is no longer on the timeline does not count as placed.
 */
export function placementReadiness(
	scene: StoryScene,
	timelineIds?: Set<string>,
): {
	ready: boolean;
	reason?: string;
} {
	const shots = scene.shots ?? [];
	const fail = (reason: string) => ({ ready: false, reason });
	if (!shots.length) return fail("It has no shot list.");
	if (!scene.shotsApproved) return fail("Approve its shot list first.");
	if (!scene.elementId) return fail("Its scene clip is not on the timeline.");
	const wordCount = shots[shots.length - 1].lastWord + 1;
	if (scene.voiceover?.words?.length !== wordCount)
		return fail("Its voiceover needs word timings first.");
	if (
		shots.some(
			(shot) =>
				shot.elementId && (!timelineIds || timelineIds.has(shot.elementId)),
		)
	)
		return fail("Its shots are already placed.");
	const images = new Map(shots.map((shot) => [shot.id, shot.image]));
	const missing = shots.some((shot) =>
		shot.kind === "card"
			? false
			: shot.kind === "crop"
				? !images.get(shot.sourceShotId ?? "")
				: !shot.image,
	);
	if (missing) return fail("Generate its shot images first.");
	return { ready: true };
}

export type ShotKeyframe = {
	path:
		| "opacity"
		| "transform.positionX"
		| "transform.scaleX"
		| "transform.scaleY";
	time: number;
	value: number;
};

/** The style's motion inside a shot and its change between shots, as keyframes. */
export function shotLook({
	motion,
	cut,
	seconds,
	canvasWidth,
}: {
	motion: Pacing["shotMotion"];
	cut: Pacing["cut"];
	seconds: number;
	canvasWidth: number;
}): ShotKeyframe[] {
	const at = (path: ShotKeyframe["path"], from: number, to: number) => [
		{ path, time: 0, value: from },
		{ path, time: seconds, value: to },
	];
	const pan = Math.round(canvasWidth * 0.03);
	const moves =
		motion === "slow-zoom"
			? [...at("transform.scaleX", 1, 1.08), ...at("transform.scaleY", 1, 1.08)]
			: motion === "pan"
				? [
						...at("transform.positionX", pan, -pan),
						...at("transform.scaleX", 1.1, 1.1),
						...at("transform.scaleY", 1.1, 1.1),
					]
				: [];
	const fade = Math.min(cut === "dip" ? 0.25 : 0.3, seconds / 3);
	const cuts: ShotKeyframe[] =
		cut === "soft"
			? [
					{ path: "opacity", time: 0, value: 0 },
					{ path: "opacity", time: fade, value: 1 },
				]
			: cut === "dip"
				? [
						{ path: "opacity", time: 0, value: 0 },
						{ path: "opacity", time: fade, value: 1 },
						{ path: "opacity", time: seconds - fade, value: 1 },
						{ path: "opacity", time: seconds, value: 0 },
					]
				: [];
	return [...moves, ...cuts];
}

/** Records the timeline clip each placed shot became. */
export function withPlacedShots(
	production: Production,
	version: number,
	placed: { sceneId: string; shotId: string; elementId: string }[],
): Production {
	return placed.reduce(
		(current, item) =>
			withScene(current, version, item.sceneId, (scene) => ({
				...scene,
				shots: scene.shots?.map((shot) =>
					shot.id === item.shotId
						? { ...shot, elementId: item.elementId }
						: shot,
				),
			})),
		production,
	);
}
