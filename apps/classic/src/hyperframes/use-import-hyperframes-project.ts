import { BatchCommand, type Command } from "@/commands";
import { AddMediaAssetCommand } from "@/commands/media";
import { AddTrackCommand, InsertElementCommand } from "@/commands/timeline";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import type { CreateTimelineElement } from "@/timeline";
import { buildElementFromMedia } from "@/timeline/element-utils";
import { mediaTime, mediaTimeFromSeconds } from "@/wasm";
import type { AgentEvent } from "./agent";
import {
	gainToDecibels,
	type HyperframesLayout,
	planAudioLanes,
} from "./layout";

export interface HyperframesProject {
	name: string;
	render: string | null;
}

const api = (project: string, file?: string) =>
	`/api/hyperframes?project=${encodeURIComponent(project)}${
		file ? `&file=${encodeURIComponent(file)}` : ""
	}`;

async function failure(response: Response, fallback: string) {
	const body = await response.json().catch(() => null);
	return new Error(body?.error ?? fallback);
}

export async function listHyperframesProjects(): Promise<HyperframesProject[]> {
	const response = await fetch("/api/hyperframes");
	if (!response.ok)
		throw await failure(response, "Could not list HyperFrames projects.");
	return (await response.json()).projects;
}

export type GenerateEvent =
	| AgentEvent
	| { type: "status"; text: string }
	| { type: "narration"; characters: number }
	| { type: "done"; project: string; text: string }
	| { type: "error"; message: string };

// Runs one generation and reports its newline-delimited JSON events.
export async function generateHyperframesVideo(
	body: {
		prompt: string;
		provider: string;
		model: string;
		seconds: number | null;
		skills: string[];
		voice: { voiceId: string; modelId: string; speed: number } | null;
		style: { source: string; slug: string } | null;
	},
	signal: AbortSignal,
	onEvent: (event: GenerateEvent) => void,
) {
	const response = await fetch("/api/hyperframes", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
		signal,
	});
	if (!response.ok || !response.body)
		throw await failure(response, "Could not start HyperFrames.");
	const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
	let buffer = "";
	for (;;) {
		const { value, done } = await reader.read();
		buffer += value ?? "";
		const lines = buffer.split("\n");
		buffer = lines.pop() ?? "";
		for (const line of lines) {
			if (line.trim()) onEvent(JSON.parse(line));
		}
		if (done) break;
	}
}

// Places a rendered HyperFrames project on the timeline as a muted video plus
// one audio clip per sound, at the playhead, as a single undoable edit.
export function useImportHyperframesProject() {
	const editor = useEditor();

	return async (name: string) => {
		const projectId = editor.project.getActive()?.metadata.id;
		if (!projectId) throw new Error("Open a project before adding media.");
		const sceneId = editor.scenes.getActiveScene().id;
		const origin = editor.playback.getCurrentTime();

		const response = await fetch(api(name));
		if (!response.ok)
			throw await failure(response, "Could not read the HyperFrames project.");
		const { layout, render } = (await response.json()) as {
			layout: HyperframesLayout;
			render: string | null;
		};
		if (!render) {
			throw new Error(
				"This project has no render yet. Render it in HyperFrames first.",
			);
		}

		const paths = [render, ...new Set(layout.audio.map(({ src }) => src))];
		const files = await Promise.all(
			paths.map(async (path) => {
				const download = await fetch(api(name, path));
				if (!download.ok)
					throw await failure(download, `Could not load ${path}.`);
				const blob = await download.blob();
				return new File([blob], path.split("/").pop() ?? path, {
					type: blob.type,
				});
			}),
		);
		const assets = await processMediaAssets({ files });
		const sourceByPath = new Map(
			layout.audio.map(({ src, source }) => [src, source]),
		);
		const error =
			assets.length !== files.length ||
			assets.some((asset) => asset.duration == null)
				? "The editor could not read all the project's media."
				: editor.project.getActive()?.metadata.id !== projectId ||
						editor.scenes.getActiveScene().id !== sceneId
					? "The active scene changed. Import the project again in the destination scene."
					: null;
		if (error) {
			for (const asset of assets) {
				if (asset.url) URL.revokeObjectURL(asset.url);
			}
			throw new Error(error);
		}

		const added = assets.map((asset, index) => ({
			asset: {
				...asset,
				...(sourceByPath.get(paths[index])
					? {
							source: sourceByPath.get(paths[index]),
						}
					: {}),
			},
		}));
		const withCommands = added.map((entry) => ({
			...entry,
			command: new AddMediaAssetCommand(projectId, entry.asset),
		}));
		const byPath = new Map(
			paths.map((path, index) => [path, withCommands[index]]),
		);
		const at = (seconds: number) =>
			mediaTime({ ticks: origin + mediaTimeFromSeconds({ seconds }) });
		const commands: Command[] = withCommands.map(({ command }) => command);

		const video = withCommands[0];
		commands.push(
			new InsertElementCommand({
				element: {
					...buildElementFromMedia({
						mediaId: video.command.getAssetId(),
						mediaType: video.asset.type,
						name,
						duration: mediaTimeFromSeconds({
							seconds: video.asset.duration ?? layout.duration,
						}),
						startTime: at(0),
					}),
					// The sounds arrive as their own clips below.
					muted: true,
				} as CreateTimelineElement,
				placement: {
					mode: "auto",
					preserveStartTime: true,
					trackType: "video",
				},
			}),
		);

		const lanes = planAudioLanes(
			layout.audio,
			(src) => byPath.get(src)?.asset.duration ?? Number.POSITIVE_INFINITY,
		);
		for (const lane of lanes) {
			const track = new AddTrackCommand("audio");
			commands.push(track);
			for (const clip of lane) {
				const source = byPath.get(clip.src);
				if (!source) continue;
				const sourceSeconds = source.asset.duration ?? clip.duration;
				const sourceDuration = mediaTimeFromSeconds({ seconds: sourceSeconds });
				const duration = mediaTimeFromSeconds({ seconds: clip.duration });
				commands.push(
					new InsertElementCommand({
						element: {
							...buildElementFromMedia({
								mediaId: source.command.getAssetId(),
								mediaType: "audio",
								name: clip.id,
								duration: sourceDuration,
								startTime: at(clip.start),
							}),
							duration,
							trimEnd: mediaTime({ ticks: sourceDuration - duration }),
							volume: gainToDecibels(clip.volume),
						} as CreateTimelineElement,
						placement: { mode: "explicit", trackId: track.getTrackId() },
					}),
				);
			}
		}

		editor.command.execute({ command: new BatchCommand(commands) });
		return { clips: layout.audio.length + 1 };
	};
}
