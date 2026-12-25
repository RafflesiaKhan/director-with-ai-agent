import type {
	Production,
	ProductionDraft,
	Shot,
	ShotImage,
	StoryScene,
} from "./contract";
import { withScene } from "./shots";

export type ShotJob = {
	sceneId: string;
	shotId: string;
	kind: "new-image" | "variant";
	sourceShotId?: string;
};

/**
 * What a run will generate: approved shot lists only, new images first so a variant's
 * source exists before it, and never a shot that already has an image.
 */
export function planShotRun(draft: ProductionDraft) {
	const approved = draft.scenes.filter(
		(scene) => scene.shotsApproved && scene.shots?.length,
	);
	const shots = approved.flatMap((scene) =>
		(scene.shots ?? []).map((shot) => ({ scene, shot })),
	);
	const pending = (kind: Shot["kind"]) =>
		shots
			.filter(({ shot }) => shot.kind === kind && !shot.image)
			.map(
				({ scene, shot }): ShotJob => ({
					sceneId: scene.id,
					shotId: shot.id,
					kind: kind as ShotJob["kind"],
					...(shot.sourceShotId ? { sourceShotId: shot.sourceShotId } : {}),
				}),
			);
	const jobs = [...pending("new-image"), ...pending("variant")];
	return {
		jobs,
		newImages: jobs.filter((job) => job.kind === "new-image").length,
		variants: jobs.filter((job) => job.kind === "variant").length,
		free: shots.filter(
			({ shot }) => shot.kind === "crop" || shot.kind === "card",
		).length,
		done: shots.filter(({ shot }) => shot.image).length,
		waiting: draft.scenes.filter(
			(scene) => scene.shots?.length && !scene.shotsApproved,
		).length,
	};
}

/** Models print dates and labels badly; on-screen text comes from cards and captions. */
const NO_TEXT =
	"No words, labels, dates or captions in the picture; text belongs on cards and captions.";

/** The prompt for one shot; `guidance` is the channel's image guidance. */
export function shotPrompt(scene: StoryScene, shot: Shot, guidance: string) {
	return shot.kind === "variant"
		? `Keep the reference picture exactly: same characters, drawing style, colours, setting and composition. Change only this: ${shot.visual}\n\n${NO_TEXT}\n\n${guidance}`.trim()
		: `${shot.visual}\n\nSetting: ${scene.setting}.\n\n${NO_TEXT}\n\n${guidance}`.trim();
}

/** Saves a generated image on its shot; a shot is never given a second image. */
export function withShotImage(
	production: Production,
	version: number,
	sceneId: string,
	shotId: string,
	image: ShotImage,
) {
	return withScene(production, version, sceneId, (scene) => {
		const shot = scene.shots?.find((item) => item.id === shotId);
		if (!shot) throw new Error(`This scene has no ${shotId}.`);
		if (shot.image && shot.image.assetId !== image.assetId)
			throw new Error(`${shotId} already has an image; it was kept.`);
		return {
			...scene,
			shots: scene.shots?.map((item) =>
				item.id === shotId ? { ...item, image } : item,
			),
		};
	});
}
