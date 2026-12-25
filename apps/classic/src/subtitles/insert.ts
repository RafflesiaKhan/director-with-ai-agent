import type { EditorCore } from "@/core";
import {
	AddTrackCommand,
	BatchCommand,
	InsertElementCommand,
} from "@/commands";
import { buildSubtitleTextElement } from "./build-subtitle-text-element";
import type { SubtitleCue, SubtitleStyleOverrides } from "./types";
import type { KaraokeCue } from "./karaoke";

/** The spoken word's colour in karaoke captions. */
export const KARAOKE_HIGHLIGHT = "#FFD43B";

export function insertCaptionChunksAsTextTrack({
	editor,
	captions,
}: {
	editor: EditorCore;
	captions: SubtitleCue[];
}): string | null {
	if (captions.length === 0) {
		return null;
	}

	const addTrackCommand = new AddTrackCommand("text", 0);
	const trackId = addTrackCommand.getTrackId();
	const canvasSize = editor.project.getActive().settings.canvasSize;
	const insertCommands = captions.map(
		(caption, index) =>
			new InsertElementCommand({
				placement: { mode: "explicit", trackId },
				element: buildSubtitleTextElement({
					index,
					caption,
					canvasSize,
				}),
			}),
	);
	editor.command.execute({
		command: new BatchCommand([addTrackCommand, ...insertCommands]),
	});

	return trackId;
}

/**
 * Karaoke captions as one new text track (one undo): one clip per spoken word,
 * each showing its caption with that word highlighted.
 */
export function insertKaraokeCaptionsAsTextTrack({
	editor,
	cues,
	style,
}: {
	editor: EditorCore;
	cues: KaraokeCue[];
	style?: SubtitleStyleOverrides;
}): string | null {
	if (cues.length === 0) return null;
	const addTrackCommand = new AddTrackCommand("text", 0);
	const trackId = addTrackCommand.getTrackId();
	const canvasSize = editor.project.getActive().settings.canvasSize;
	const insertCommands = cues.map(
		(cue, index) =>
			new InsertElementCommand({
				placement: { mode: "explicit", trackId },
				element: {
					...buildSubtitleTextElement({
						index,
						caption: { ...cue, style },
						canvasSize,
					}),
					highlight: { ...cue.highlight, color: KARAOKE_HIGHLIGHT },
				},
			}),
	);
	editor.command.execute({
		command: new BatchCommand([addTrackCommand, ...insertCommands]),
	});
	return trackId;
}
