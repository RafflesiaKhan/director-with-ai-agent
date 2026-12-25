import { BatchCommand, InsertElementCommand } from "@/commands";
import { UpdateElementsCommand } from "@/commands/timeline";
import { AddClipEffectCommand } from "@/commands/timeline/element/effects/add-effect";
import type { EditorCore } from "@/core";
import { COLOR_FILTER } from "@/effects/definitions/color-filter";
import { addExtensionMedia } from "@/media/add-extension-media";
import {
	createEmojiFile,
	EMOJI_SCALE,
	emojiStickerId,
} from "@/stickers/providers/emoji";
import { isVisualElement } from "@/timeline";
import { buildEffectElement, buildTextElement } from "@/timeline/element-utils";
import type { ElementRef } from "@/timeline/types";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";
import { librarySource } from "./catalogue";
import { fetchLibraryAudio } from "./fetch-audio";
import { applyMotion, applyMove } from "./motions";
import { addLibraryPage } from "./place";
import { findLibraryItem, pageTexts } from "./search";
import { libraryTextPreset } from "./text-styles";

const MOVE_SECONDS = 0.5;

export interface AddItemInput {
	itemId: string;
	startSeconds: number | null;
	seconds: number | null;
	clipIds: string[] | null;
	words: { name: string; text: string }[] | null;
}

/** Adds any library item the way its own panel does, as one command to undo. */
export async function addLibraryItem(
	editor: EditorCore,
	{ itemId, startSeconds, seconds, clipIds, words }: AddItemInput,
	/** Throws when the timeline is no longer the one the request was about. */
	check: () => void,
	signal?: AbortSignal,
) {
	const item = await findLibraryItem(itemId);
	if (!item)
		throw new Error("Search the library first and use an itemId it returned.");
	check();
	const at =
		startSeconds ??
		mediaTimeToSeconds({ time: editor.playback.getCurrentTime() });
	const startTime = mediaTimeFromSeconds({ seconds: at });
	const canvas = editor.project.getActive().settings.canvasSize;
	const { tracks } = editor.scenes.getActiveScene();
	const clips = [tracks.main, ...tracks.overlay, ...tracks.audio].flatMap(
		(track) =>
			track.elements
				.filter(({ id }) => clipIds?.includes(id))
				.map((element) => ({ trackId: track.id, element })),
	);
	if (clips.length !== new Set(clipIds).size)
		throw new Error(
			"A clip id is not on the timeline. Read the project again.",
		);
	const refs: ElementRef[] = clips.map(({ trackId, element }) => ({
		trackId,
		elementId: element.id,
	}));
	const run = (commands: ConstructorParameters<typeof BatchCommand>[0]) => {
		const command = new BatchCommand(commands);
		editor.command.execute({ command });
		return command;
	};
	const added = { itemId, name: item.name, kind: item.kind };

	switch (item.kind) {
		case "sound":
		case "music":
		case "emoji": {
			const isEmoji = item.kind === "emoji";
			const { command } = await addExtensionMedia(
				editor,
				[
					item.kind === "emoji"
						? await createEmojiFile(emojiStickerId(item))
						: await fetchLibraryAudio(item, signal),
				],
				librarySource(item),
				{
					startTime,
					signal,
					beforeExecute: check,
					...(isEmoji ? { overlayScale: EMOJI_SCALE } : {}),
				},
			);
			return { command, ...added, start: at };
		}
		case "title":
		case "sticker":
		case "overlay":
		case "transition": {
			const length =
				item.kind === "overlay" ? (seconds ?? item.seconds) : item.seconds;
			const start =
				item.kind === "transition" ? Math.max(0, at - length / 2) : at;
			const { command, clipIds: ids } = await addLibraryPage(editor, {
				page: item,
				choices: { texts: pageTexts(item, words ?? []), seconds: length },
				startTimes: [mediaTimeFromSeconds({ seconds: start })],
				signal,
				check,
			});
			return { command, ...added, clipIds: ids, start, seconds: length };
		}
		case "clip-motion":
		case "text-motion": {
			const updates = applyMotion({
				tracks,
				selected: refs,
				item,
				seconds: seconds ?? undefined,
				canvas,
			});
			if (!updates.length)
				throw new Error(
					item.kind === "text-motion"
						? "Give the clipIds of text clips."
						: "Give the clipIds of video, image, text or graphic clips.",
				);
			return {
				command: run([new UpdateElementsCommand({ updates })]),
				...added,
				clipIds: updates.map(({ elementId }) => elementId),
			};
		}
		case "move": {
			const { updates, incoming } = applyMove({
				tracks,
				selected: refs,
				item,
				seconds: seconds ?? MOVE_SECONDS,
				canvas,
			});
			if (!incoming.length)
				throw new Error(
					"No cut found: give a clip that starts right where another clip on its track ends.",
				);
			return {
				command: run([new UpdateElementsCommand({ updates })]),
				...added,
				clipIds: incoming.map(({ elementId }) => elementId),
			};
		}
		case "filter": {
			const params = { filter: item.id };
			const pictures = clips.filter(({ element }) => isVisualElement(element));
			if (clipIds && !pictures.length)
				throw new Error("A colour filter needs a clip with a picture.");
			const command = run(
				clipIds
					? pictures.map(
							({ trackId, element }) =>
								new AddClipEffectCommand({
									trackId,
									elementId: element.id,
									effectType: COLOR_FILTER,
									params,
								}),
						)
					: [
							new InsertElementCommand({
								placement: { mode: "auto", trackType: "effect" },
								element: buildEffectElement({
									effectType: COLOR_FILTER,
									params,
									startTime,
								}),
							}),
						],
			);
			return { command, ...added, clipIds };
		}
		case "text-style": {
			const { style } = libraryTextPreset(item, canvas.height);
			const texts = clips.filter(({ element }) => element.type === "text");
			if (clipIds && !texts.length)
				throw new Error("Give the clipIds of text clips.");
			const {
				content: _content,
				fontSize: _size,
				letterSpacing: _spacing,
				...look
			} = style;
			const command = run([
				clipIds
					? new UpdateElementsCommand({
							updates: texts.map(({ trackId, element }) => ({
								trackId,
								elementId: element.id,
								// Unset parts take away an earlier style's outline, glow and fill.
								patch: {
									outline: undefined,
									shadows: undefined,
									gradient: undefined,
									...look,
								},
							})),
						})
					: new InsertElementCommand({
							placement: { mode: "auto", trackType: "text" },
							element: buildTextElement({
								raw: {
									...style,
									name: item.name,
									content: words?.[0]?.text ?? item.name,
								},
								startTime,
							}),
						}),
			]);
			return { command, ...added, clipIds };
		}
	}
}
