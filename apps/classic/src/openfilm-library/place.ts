import { AddTrackCommand } from "@/commands/timeline/track/add-track";
import { BatchCommand, InsertElementCommand, type Command } from "@/commands";
import { AddMediaAssetCommand } from "@/commands/media";
import type { EditorCore } from "@/core";
import { processMediaAssets } from "@/media/processing";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { type MediaTime, mediaTimeFromSeconds } from "@/wasm";
import { LIBRARY_NAME, librarySource } from "./catalogue";
import { overlayTarget, separateSpans } from "./overlay-target";
import { type PageRequest, pageLayout } from "./page-request";
import type { LibraryPage } from "./types";

async function renderedFile(
	page: LibraryPage,
	request: PageRequest,
	signal?: AbortSignal,
) {
	const response = await fetch("/api/openfilm-library/render", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(request),
		signal,
	});
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error ?? "The item did not render.");
	}
	return {
		key: response.headers.get("X-Render-Key") ?? "",
		file: new File([await response.blob()], `${page.name}.webm`, {
			type: "video/webm",
		}),
	};
}

/** What the creator may change about a page before it is made into a clip. */
export interface PageChoices {
	texts?: Record<string, string>;
	colors?: Record<string, string>;
	seconds?: number;
}

/**
 * Makes a page into a transparent clip and lays it over the video, once at every start time.
 * The clip is made once however often it is used, and one undo takes everything away.
 */
export async function addLibraryPage(
	editor: EditorCore,
	{
		page,
		choices = {},
		startTimes,
		signal,
		check,
	}: {
		page: LibraryPage;
		choices?: PageChoices;
		startTimes: MediaTime[];
		signal?: AbortSignal;
		/** Runs right before the clip is placed, and may throw to stop it. */
		check?: () => void;
	},
) {
	const project = editor.project.getActive();
	const projectId = project.metadata.id;
	const sceneId = editor.scenes.getActiveScene().id;
	const { scale, ...size } = pageLayout(page, project.settings.canvasSize);
	const seconds = choices.seconds ?? page.seconds;
	const { key, file } = await renderedFile(
		page,
		{
			id: page.id,
			texts: choices.texts ?? {},
			colors: choices.colors ?? {},
			seconds,
			...size,
		},
		signal,
	);
	const assetId = `${page.id}#${key}`;
	const findAsset = () =>
		editor.media
			.getAssets()
			.find(
				({ source }) =>
					source?.provider === LIBRARY_NAME && source.assetId === assetId,
			);
	const [processed] = findAsset()
		? []
		: await processMediaAssets({ files: [file] });
	signal?.throwIfAborted();
	if (
		editor.project.getActiveOrNull()?.metadata.id !== projectId ||
		editor.scenes.getActiveScene().id !== sceneId
	)
		throw new Error("The scene changed while the item was made. Add it again.");

	const existing = findAsset();
	if (!existing && !processed)
		throw new Error("The editor could not read the finished clip.");
	const addAsset = existing
		? null
		: new AddMediaAssetCommand(projectId, {
				...processed,
				source: librarySource(page, assetId),
			});
	const mediaId = existing?.id ?? addAsset?.getAssetId() ?? "";
	const duration = mediaTimeFromSeconds({
		seconds: existing?.duration ?? processed?.duration ?? seconds,
	});
	const spans = separateSpans(
		startTimes.map((startTime) => ({ startTime, duration })),
	);
	const target = overlayTarget(editor.scenes.getActiveScene().tracks, spans);
	const addTrack =
		"newTrackIndex" in target
			? new AddTrackCommand("video", target.newTrackIndex)
			: null;
	const trackId =
		"trackId" in target ? target.trackId : (addTrack?.getTrackId() ?? "");
	const inserts = spans.map(({ startTime }) => {
		const element = buildElementFromMedia({
			mediaId,
			mediaType: "video",
			name: page.name,
			duration,
			startTime,
		});
		if (element.type !== "video") throw new Error("Expected a video clip.");
		return new InsertElementCommand({
			element: {
				...element,
				transform: { ...element.transform, scaleX: scale, scaleY: scale },
				...(page.blend ? { blendMode: page.blend } : {}),
			},
			placement: { mode: "explicit", trackId },
			keepCanvas: true,
		});
	});
	const commands: Command[] = [];
	if (addAsset) commands.push(addAsset);
	if (addTrack) commands.push(addTrack);
	commands.push(...inserts);
	check?.();
	const command = new BatchCommand(commands);
	editor.command.execute({ command });
	return {
		command,
		clipIds: inserts.map((insert) => insert.getElementId()),
		trackId,
		skipped: startTimes.length - spans.length,
	};
}
