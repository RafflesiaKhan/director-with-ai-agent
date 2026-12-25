import { BatchCommand, InsertElementCommand, type Command } from "@/commands";
import type { EditorCore } from "@/core";
import type { MediaAsset } from "@/media/types";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTimeFromSeconds, type MediaTime } from "@/wasm";

export async function addExtensionMedia(
	editor: EditorCore,
	input: File[] | (() => Promise<File[]>),
	source?: MediaAsset["source"],
	options?: {
		startTime?: MediaTime;
		signal?: AbortSignal;
		expectedProjectId?: string;
		expectedSceneId?: string;
		beforeExecute?: () => void;
		/** Adds pictures as a small overlay: their share of the frame, without reshaping the project. */
		overlayScale?: number;
	},
) {
	const projectId = editor.project.getActive()?.metadata.id;
	if (!projectId) throw new Error("Open a project before adding media.");
	const sceneId = editor.scenes.getActiveScene().id;
	let startTime = options?.startTime ?? editor.playback.getCurrentTime();
	const files = typeof input === "function" ? await input() : input;
	options?.signal?.throwIfAborted();
	const { processMediaAssets } = await import("@/media/processing");
	const { AddMediaAssetCommand } = await import("@/commands/media");
	const { DEFAULT_NEW_ELEMENT_DURATION } = await import("@/timeline/creation");
	const assets = await processMediaAssets({ files });
	options?.signal?.throwIfAborted();
	const error =
		!assets.length || assets.length !== files.length
			? "The editor could not read all the selected media."
			: (options?.expectedProjectId !== undefined &&
						options.expectedProjectId !== projectId) ||
					editor.project.getActive()?.metadata.id !== projectId ||
					(options?.expectedSceneId !== undefined &&
						options.expectedSceneId !== sceneId) ||
					editor.scenes.getActiveScene().id !== sceneId
				? "The active scene changed. Add the media again in the destination scene."
				: null;
	if (error) {
		for (const asset of assets) if (asset.url) URL.revokeObjectURL(asset.url);
		throw new Error(error);
	}

	const commands: Command[] = [];
	const mediaIds: string[] = [];
	for (const asset of assets) {
		const addAsset = new AddMediaAssetCommand(projectId, {
			...asset,
			...(source ? { source } : {}),
		});
		const duration =
			asset.duration == null
				? DEFAULT_NEW_ELEMENT_DURATION
				: mediaTimeFromSeconds({ seconds: asset.duration });
		const element = buildElementFromMedia({
			mediaId: addAsset.getAssetId(),
			mediaType: asset.type,
			name: asset.name,
			duration,
			startTime,
		});
		const scale = options?.overlayScale;
		commands.push(
			addAsset,
			new InsertElementCommand({
				element:
					scale && "transform" in element
						? {
								...element,
								transform: {
									...element.transform,
									scaleX: scale,
									scaleY: scale,
								},
							}
						: element,
				keepCanvas: scale !== undefined,
				placement: {
					mode: "auto",
					preserveStartTime: true,
					trackType: asset.type === "audio" ? "audio" : "video",
				},
			}),
		);
		mediaIds.push(addAsset.getAssetId());
		startTime = (startTime + duration) as MediaTime;
	}
	options?.signal?.throwIfAborted();
	options?.beforeExecute?.();
	options?.signal?.throwIfAborted();
	const command = new BatchCommand(commands);
	editor.command.execute({ command });
	return { command, mediaIds };
}
