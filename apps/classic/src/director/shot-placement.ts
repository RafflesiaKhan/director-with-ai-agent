import {
	AddTrackCommand,
	BatchCommand,
	InsertElementCommand,
} from "@/commands";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import { UpsertKeyframeCommand } from "@/commands/timeline";
import type { EditorCore } from "@/core";
import type { ProductionDraft } from "@/production/contract";
import {
	placementReadiness,
	shotLook,
	shotSpans,
	withPlacedShots,
} from "@/production/shot-placement";
import { buildSubtitleTextElement } from "@/subtitles/build-subtitle-text-element";
import { SENTENCE_BOX_STYLE } from "@/subtitles/sentence-captions";
import { buildElementFromMedia } from "@/timeline/element-utils";
import type { TimelineElement } from "@/timeline/types";
import {
	type MediaTime,
	mediaTimeFromSeconds,
	mediaTimeToSeconds,
} from "@/wasm";
import { sceneTracks } from "./project-context";

/** Crops reuse their source picture, closer in. */
const CROP_SCALE = 1.35;

/**
 * Places every ready scene's shots on a new track just above the scene images (cards
 * on a text track at the top), at their
 * words, with the style's motion and cut: one undo removes them all.
 */
export function placeShots(editor: EditorCore, draft: ProductionDraft) {
	const production = editor.project.getActive().production;
	if (!production) throw new Error("There is no production draft.");
	const elements = sceneTracks(editor.scenes.getActiveScene()).flatMap(
		(track) => track.elements as readonly TimelineElement[],
	);
	const seconds = (time: MediaTime) => mediaTimeToSeconds({ time });
	const canvas = editor.project.getActive().settings.canvasSize;
	const pacing = production.series?.guidelineSnapshot?.pacing;
	const ids = new Set(elements.map((item) => item.id));
	const ready = draft.scenes.filter(
		(scene) => placementReadiness(scene, ids).ready,
	);
	if (ready.length === 0)
		throw new Error(
			"No scene is ready: approve the shot list, time the voiceover and generate the shot images first.",
		);
	// Pictures go just above the scene images, below caption and other overlay tracks.
	const pictures = new AddTrackCommand(
		"video",
		editor.scenes.getActiveScene().tracks.overlay.length,
	);
	const needsText = ready.some((scene) =>
		scene.shots?.some((shot) => shot.kind === "card"),
	);
	const text = needsText ? new AddTrackCommand("text", 0) : null;
	const commands = [];
	const placed: { sceneId: string; shotId: string; elementId: string }[] = [];
	for (const scene of ready) {
		const sceneClip = elements.find((item) => item.id === scene.elementId);
		const voice = elements.find(
			(item) => item.id === scene.voiceover?.elementId,
		);
		const shots = scene.shots ?? [];
		if (!sceneClip || !voice || !scene.voiceover?.words) continue;
		const spans = shotSpans({
			shots,
			words: scene.voiceover.words,
			audioStart: seconds(voice.startTime) - seconds(voice.trimStart),
			sceneStart: seconds(sceneClip.startTime),
			sceneEnd: seconds(sceneClip.startTime) + seconds(sceneClip.duration),
		});
		for (const [index, shot] of shots.entries()) {
			const span = spans[index];
			const length = span.end - span.start;
			const startTime = mediaTimeFromSeconds({ seconds: span.start });
			const duration = mediaTimeFromSeconds({ seconds: length });
			const name = `${scene.name ?? "Scene"} · ${shot.id}`;
			const assetId =
				shot.kind === "crop"
					? shots.find((item) => item.id === shot.sourceShotId)?.image?.assetId
					: shot.image?.assetId;
			const scale = shot.kind === "crop" ? CROP_SCALE : 1;
			let insert: InsertElementCommand;
			let trackId: string;
			if (shot.kind === "card" && text) {
				trackId = text.getTrackId();
				insert = new InsertElementCommand({
					placement: { mode: "explicit", trackId },
					element: {
						...buildSubtitleTextElement({
							index,
							caption: {
								text: shot.cardText ?? shot.text,
								startTime: span.start,
								duration: length,
								style: {
									...SENTENCE_BOX_STYLE,
									fontSize: 9,
									fontWeight: "bold",
									placement: { verticalAlign: "middle" },
								},
							},
							canvasSize: canvas,
						}),
						name,
					},
				});
			} else if (assetId) {
				trackId = pictures.getTrackId();
				const element = buildElementFromMedia({
					mediaId: assetId,
					mediaType: "image",
					name,
					duration,
					startTime,
				});
				insert = new InsertElementCommand({
					placement: { mode: "explicit", trackId },
					element:
						"transform" in element && element.transform
							? {
									...element,
									transform: {
										...element.transform,
										scaleX: scale,
										scaleY: scale,
									},
								}
							: element,
				});
			} else continue;
			commands.push(insert);
			const elementId = insert.getElementId();
			placed.push({ sceneId: scene.id, shotId: shot.id, elementId });
			const look = shotLook({
				motion: shot.kind === "card" ? "none" : (pacing?.shotMotion ?? "none"),
				cut: pacing?.cut ?? "hard",
				seconds: length,
				canvasWidth: canvas.width,
			});
			for (const keyframe of look)
				commands.push(
					new UpsertKeyframeCommand({
						trackId,
						elementId,
						propertyPath: keyframe.path,
						time: mediaTimeFromSeconds({ seconds: keyframe.time }),
						value: keyframe.path.startsWith("transform.scale")
							? keyframe.value * scale
							: keyframe.value,
						interpolation: "linear",
					}),
				);
		}
	}
	editor.command.execute({
		command: new BatchCommand([
			pictures,
			...(text ? [text] : []),
			...commands,
			new UpdateProductionCommand(
				withPlacedShots(production, draft.version, placed),
			),
		]),
	});
	return { scenes: ready.length, shots: placed.length };
}
