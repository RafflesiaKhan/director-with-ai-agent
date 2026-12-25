"use client";

import {
	MissingProvider,
	useHostedTrial,
	useBrowserProviderKey,
} from "@/settings/feature-availability";

import { isLocalWorkspace } from "@/services/storage/local-workspace";
import { providerFetch } from "@/settings/browser-keys";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import type { EditorCore } from "@/core";
import { useEditor } from "@/editor/use-editor";
import {
	type ProductionDraft,
	type WordTiming,
	wordTimingsSchema,
} from "@/production/contract";
import { voiceoverWithWords } from "./voiceover-plan";
import { sceneTracks } from "./project-context";
import { KARAOKE_STYLE, sentenceCaptions } from "@/subtitles/sentence-captions";
import {
	insertCaptionChunksAsTextTrack,
	insertKaraokeCaptionsAsTextTrack,
} from "@/subtitles/insert";
import { karaokeCues } from "@/subtitles/karaoke";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";
import type { TimelineElement } from "@/timeline/types";
import {
	BatchCommand,
	MoveElementCommand,
	UpdateElementsCommand,
} from "@/commands";
import { planSceneFit, type SceneToFit } from "@/production/scene-fit";

async function alignVoiceover(
	editor: EditorCore,
	assetId: string,
	text: string,
	signal: AbortSignal,
): Promise<WordTiming[]> {
	const asset = editor.media
		.getAssets()
		.find((item) => item.id === assetId && item.type === "audio");
	if (!asset)
		throw new Error("The voiceover audio is missing from the project.");
	if (!isLocalWorkspace() && asset.file.size > 4_000_000)
		throw new Error(
			"Hosted word timing accepts audio files up to 4 MB. Use the local app for larger files.",
		);
	const form = new FormData();
	form.set(
		"file",
		asset.file.type.startsWith("audio/")
			? asset.file
			: new File([asset.file], asset.file.name, { type: "audio/mpeg" }),
	);
	form.set("text", text);
	const response = await providerFetch("/api/elevenlabs/align", "elevenlabs", {
		method: "POST",
		body: form,
		signal,
	});
	const body = await response.json().catch(() => null);
	if (!response.ok)
		throw new Error(
			body?.error ?? `Alignment failed (HTTP ${response.status}).`,
		);
	return wordTimingsSchema.parse(body?.words);
}

/**
 * Times the words of each chosen scene's existing voiceover with ElevenLabs forced
 * alignment, then saves them all as one undoable edit.
 */
export async function timeSceneVoiceovers({
	editor,
	version,
	sceneIds,
	signal,
	progress,
}: {
	editor: EditorCore;
	version: number;
	sceneIds: string[];
	signal: AbortSignal;
	progress: (done: number) => void;
}) {
	const start = editor.project.getActive().production;
	const timed: [string, WordTiming[]][] = [];
	for (const sceneId of sceneIds) {
		const voiceover = start?.drafts
			.find((draft) => draft.version === version)
			?.scenes.find((scene) => scene.id === sceneId)?.voiceover;
		if (!voiceover) continue;
		timed.push([
			sceneId,
			await alignVoiceover(editor, voiceover.assetId, voiceover.text, signal),
		]);
		progress(timed.length);
	}
	const current = editor.project.getActive().production;
	if (!current || current !== start)
		throw new Error(
			"The production draft changed while timing. Nothing was saved; try again.",
		);
	const next = timed.reduce(
		(production, [sceneId, words]) =>
			voiceoverWithWords(production, version, sceneId, words),
		current,
	);
	editor.command.execute({ command: new UpdateProductionCommand(next) });
	await editor.save.flush({ throwOnError: true });
	return timed.length;
}

/**
 * Adds sentence captions for every scene whose voiceover has word timings, as one
 * new text track (one undo). Refuses if the same captions are already there.
 */
export function addSentenceCaptions(
	editor: EditorCore,
	draft: ProductionDraft,
	karaoke = false,
) {
	const elements = sceneTracks(editor.scenes.getActiveScene()).flatMap(
		(track) => track.elements as readonly TimelineElement[],
	);
	const scenes = draft.scenes.flatMap((scene) => {
		const voiceover = scene.voiceover;
		const clip = elements.find((item) => item.id === voiceover?.elementId);
		if (!voiceover?.words?.length || !clip) return [];
		// Word times are relative to the audio file; the clip may be trimmed at its start.
		const startSeconds =
			mediaTimeToSeconds({ time: clip.startTime }) -
			mediaTimeToSeconds({ time: clip.trimStart });
		return [{ startSeconds, words: voiceover.words }];
	});
	const captions = sentenceCaptions({ scenes });
	if (captions.length === 0)
		throw new Error("No placed voiceover has word timings yet.");
	const first = captions[0];
	const already = elements.some(
		(item) =>
			item.type === "text" &&
			// Sentence and karaoke captions are different kinds; only like blocks like.
			Boolean(item.highlight) === karaoke &&
			item.content.replace(/\s+/g, " ").trim() === first.text &&
			Math.abs(mediaTimeToSeconds({ time: item.startTime }) - first.startTime) <
				0.05,
	);
	if (already)
		throw new Error(
			"These captions are already on the timeline. Undo or delete that caption track first.",
		);
	if (karaoke)
		insertKaraokeCaptionsAsTextTrack({
			editor,
			cues: captions.flatMap((caption) => karaokeCues(caption)),
			style: KARAOKE_STYLE,
		});
	else insertCaptionChunksAsTextTrack({ editor, captions });
	return { captions: captions.length, scenes: scenes.length };
}

/**
 * Fits each placed scene to its voiceover (ending a short pause after the last
 * spoken word) and moves later scenes and voiceovers to match, in one undo.
 */
export function fitScenesToVoiceovers(
	editor: EditorCore,
	draft: ProductionDraft,
) {
	const seconds = (time: Parameters<typeof mediaTimeToSeconds>[0]["time"]) =>
		mediaTimeToSeconds({ time });
	const placed = sceneTracks(editor.scenes.getActiveScene()).flatMap((track) =>
		(track.elements as readonly TimelineElement[]).map((element) => ({
			element,
			span: {
				id: element.id,
				trackId: track.id,
				start: seconds(element.startTime),
				duration: seconds(element.duration),
			},
		})),
	);
	const find = (id?: string) => placed.find((item) => item.element.id === id);
	const used = new Set<string>();
	const scenes = draft.scenes.flatMap((scene): SceneToFit[] => {
		const clip = find(scene.elementId);
		if (!clip) return [];
		used.add(clip.span.id);
		const voice = find(scene.voiceover?.elementId);
		if (!voice) return [{ name: scene.name ?? scene.id, clip: clip.span }];
		used.add(voice.span.id);
		const words = scene.voiceover?.words;
		// Word times are relative to the audio file; the clip may be trimmed at its start.
		const speechEnd = words?.length
			? words[words.length - 1].end - seconds(voice.element.trimStart)
			: voice.span.duration;
		return [
			{
				name: scene.name ?? scene.id,
				clip: clip.span,
				voice: { ...voice.span, speechEnd },
			},
		];
	});
	const plan = planSceneFit({
		scenes,
		others: placed
			.filter((item) => !used.has(item.span.id))
			.map((item) => ({ ...item.span, name: item.element.name })),
	});
	editor.command.execute({
		command: new BatchCommand([
			new UpdateElementsCommand({
				updates: plan.resizes.map((item) => ({
					trackId: item.trackId,
					elementId: item.id,
					patch: { duration: mediaTimeFromSeconds({ seconds: item.duration }) },
				})),
			}),
			...(plan.moves.length
				? [
						new MoveElementCommand({
							moves: plan.moves.map((item) => ({
								elementId: item.id,
								sourceTrackId: item.trackId,
								targetTrackId: item.trackId,
								newStartTime: mediaTimeFromSeconds({ seconds: item.start }),
							})),
						}),
					]
				: []),
		]),
	});
	return plan;
}

export function WordTimings({ draft }: { draft: ProductionDraft }) {
	const hosted = useHostedTrial();
	const keyReady = useBrowserProviderKey("elevenlabs");
	const editor = useEditor();
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const controller = useRef<AbortController | null>(null);
	const voiced = draft.scenes.filter((scene) => scene.voiceover);
	const missing = voiced.filter((scene) => !scene.voiceover?.words);
	const timedCount = voiced.length - missing.length;
	if (voiced.length === 0) return null;
	const run = async () => {
		controller.current = new AbortController();
		setBusy(true);
		setMessage("");
		try {
			const count = await timeSceneVoiceovers({
				editor,
				version: draft.version,
				sceneIds: missing.map((scene) => scene.id),
				signal: controller.current.signal,
				progress: (done) => setMessage(`Timing ${done} of ${missing.length}…`),
			});
			setMessage(
				`Saved word timings for ${count} voiceovers. Undo removes them.`,
			);
		} catch (cause) {
			setMessage(cause instanceof Error ? cause.message : "Timing failed.");
		} finally {
			setBusy(false);
		}
	};
	return (
		<section
			aria-label="Word timings and captions"
			className="mt-3 flex flex-col gap-1 rounded-md border p-2 text-xs"
		>
			<p className="font-medium">Word timings and captions</p>
			<p className="text-muted-foreground" role="status">
				{voiced.length - missing.length} of {voiced.length} voiceovers timed.
				Captions and shot cuts use these. Timing existing audio uses ElevenLabs
				forced alignment (a paid call per voiceover).
			</p>
			{missing.length > 0 &&
				(hosted && !keyReady ? (
					<MissingProvider provider="elevenlabs" />
				) : (
					<Button size="sm" variant="outline" disabled={busy} onClick={run}>
						{busy ? "Timing…" : `Get word timings (${missing.length})`}
					</Button>
				))}
			<Button
				size="sm"
				variant="outline"
				disabled={busy}
				onClick={() => {
					try {
						const plan = fitScenesToVoiceovers(editor, draft);
						const total = plan.shift >= 0 ? "longer" : "shorter";
						setMessage(
							`Fitted ${plan.changes.length} scenes to their voiceovers (${plan.changes
								.map(
									(item) =>
										`${item.name} ${item.before.toFixed(1)}s → ${item.after.toFixed(1)}s`,
								)
								.join(
									"; ",
								)}). The video is ${Math.abs(plan.shift).toFixed(1)}s ${total}. Undo restores the timing.`,
						);
					} catch (cause) {
						setMessage(cause instanceof Error ? cause.message : "Fit failed.");
					}
				}}
			>
				Fit scenes to voiceovers
			</Button>
			{timedCount > 0 &&
				([false, true] as const).map((karaoke) => (
					<Button
						key={String(karaoke)}
						size="sm"
						variant="outline"
						disabled={busy}
						onClick={() => {
							try {
								const added = addSentenceCaptions(editor, draft, karaoke);
								setMessage(
									`Added ${added.captions} ${karaoke ? "karaoke" : "sentence"} captions for ${added.scenes} scenes on a new text track. Undo removes them; edit them in the Captions panel or on the timeline.`,
								);
							} catch (cause) {
								setMessage(
									cause instanceof Error ? cause.message : "Captions failed.",
								);
							}
						}}
					>
						{karaoke
							? `Add karaoke captions (${timedCount} scenes)`
							: `Add sentence captions (${timedCount} scenes)`}
					</Button>
				))}
			{message && <p role="status">{message}</p>}
		</section>
	);
}
