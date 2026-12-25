// Plan 32 · K1–K2: the Director's read_transcript and make_clip_video, run in the browser.
import type { EditorCore } from "@/core";
import { editorToolSchemas } from "@/director/editor-tool-contract";
import { floatToFrameRate } from "@/fps/utils";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { buildDefaultScene } from "@/timeline/scenes";
import type { AudioElement, VideoElement } from "@/timeline/types";
import { generateUUID } from "@/utils/id";
import { mediaTimeFromSeconds, ZERO_MEDIA_TIME } from "@/wasm";
import { snapToPhrases, transcriptPage, trimFor } from "./find-moment";
import { transcriptOf } from "./transcripts";

export async function runClipTool(
	editor: EditorCore,
	name: "read_transcript" | "make_clip_video",
	args: unknown,
) {
	const mediaId =
		name === "read_transcript"
			? editorToolSchemas.read_transcript.parse(args).mediaId
			: editorToolSchemas.make_clip_video.parse(args).mediaId;
	const asset = editor.media.getAssets().find((item) => item.id === mediaId);
	if (!asset)
		throw new Error(
			"No such media in this project. Use search_project_media for real ids.",
		);
	if (asset.type === "image") throw new Error("Images have no speech.");
	const state = transcriptOf(asset);
	if (state.status === "failed") throw new Error(state.error);

	if (name === "read_transcript") {
		const { offset } = editorToolSchemas.read_transcript.parse(args);
		if (state.status === "transcribing")
			return {
				mediaId,
				status: state.status,
				step: state.step,
				progress: state.progress,
				next: "Transcribing in the browser. Tell the creator to ask again in a minute or two; do not read again this turn.",
			};
		return {
			mediaId,
			name: asset.name,
			status: state.status,
			seconds: asset.duration ?? null,
			...transcriptPage(state.phrases, offset),
			note: "Whisper times are per phrase, not per word.",
		};
	}

	const input = editorToolSchemas.make_clip_video.parse(args);
	if (state.status !== "ready")
		throw new Error("The transcript is not ready. Read it again later.");
	const source = asset.duration;
	if (!source || !Number.isFinite(source))
		throw new Error("This media has no measured length.");
	const cut = snapToPhrases(
		state.phrases,
		input.startSeconds,
		input.endSeconds,
		source,
	);
	const trim = trimFor(cut.start, cut.end, source);
	const time = (seconds: number) => mediaTimeFromSeconds({ seconds });
	const clip = {
		...buildElementFromMedia({
			mediaId: asset.id,
			mediaType: asset.type,
			name: input.name,
			startTime: ZERO_MEDIA_TIME,
			duration: time(trim.duration),
		}),
		id: generateUUID(),
		trimStart: time(trim.trimStart),
		trimEnd: time(trim.trimEnd),
		sourceDuration: time(source),
	};
	const scene = buildDefaultScene({ name: "Main scene", isMain: true });
	if (clip.type === "video")
		scene.tracks.main.elements.push(clip as VideoElement);
	else
		scene.tracks.audio.push({
			id: generateUUID(),
			name: "Audio",
			type: "audio",
			elements: [clip as AudioElement],
			muted: false,
		});
	const size =
		asset.type === "video" && asset.width && asset.height
			? { width: asset.width, height: asset.height }
			: null;
	const projectId = await editor.project.saveProjectBeside({
		name: input.name,
		scene,
		mediaAssets: [asset],
		settings: {
			...(size ? { canvasSize: size, originalCanvasSize: size } : {}),
			...(asset.type === "video" && asset.fps
				? { fps: floatToFrameRate(asset.fps) }
				: {}),
		},
	});
	return {
		projectId,
		name: input.name,
		start: cut.start,
		end: cut.end,
		seconds: Math.round((cut.end - cut.start) * 100) / 100,
		phrases: [cut.firstPhrase, cut.lastPhrase],
		text: cut.text.slice(0, 2000),
		next: "Saved as a new project in Projects, not opened. This project is unchanged.",
	};
}
