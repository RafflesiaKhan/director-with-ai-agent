"use client";

import {
	HostedNotice,
	MissingProvider,
	useHostedTrial,
	useBrowserProviderKey,
} from "@/settings/feature-availability";

import { providerFetch } from "@/settings/browser-keys";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useEditor } from "@/editor/use-editor";
import type { StoryScene } from "@/production/contract";
import {
	voiceStudioRequest,
	type VoiceStudioOptions,
} from "@/ai-voice/voice-studio";
import { mediaTimeToSeconds } from "@/wasm";
import type { TimelineElement } from "@/timeline/types";
import { sceneTracks } from "./project-context";
import { reviewSceneTiming } from "./scene-timing";
import { SceneVoiceoverFit } from "./scene-voiceover-fit";
import { SceneSpeechPerformance } from "./scene-speech-performance";
import {
	voiceJobSchema,
	voiceJobKey,
	withGenerationLock,
} from "./generation-state";
import { sceneGeneration } from "./scene-generation";
import { useGenerationJob } from "./use-generation-job";
export function SceneVoiceover({
	scene,
	version,
}: {
	scene: StoryScene;
	version: number;
}) {
	const hosted = useHostedTrial();
	const geminiReady = useBrowserProviderKey("gemini");
	const editor = useEditor(),
		projectId = useEditor(
			(e) => e.project.getActiveOrNull()?.metadata.id ?? "none",
		),
		classicSceneId = useEditor(
			(e) => e.scenes.getActiveSceneOrNull()?.id ?? "none",
		),
		assets = useEditor((e) => e.media.getAssets());
	const activeScene = useEditor((e) => e.scenes.getActiveSceneOrNull());
	const scope = useMemo(
		() => ({ projectId, classicSceneId, version, sceneId: scene.id }),
		[projectId, classicSceneId, version, scene.id],
	);
	const service = useMemo(
		() => sceneGeneration(editor, scope),
		[editor, scope],
	);
	const {
		job,
		error: historyError,
		loaded,
	} = useGenerationJob(voiceJobKey(scope), voiceJobSchema);
	const [options, setOptions] = useState<VoiceStudioOptions>(),
		[engine, setEngine] = useState("omnivoice"),
		[voice, setVoice] = useState("default"),
		[busy, setBusy] = useState(false),
		[error, setError] = useState("");
	const controller = useRef<AbortController | null>(null),
		running = useRef(false);
	useEffect(() => () => controller.current?.abort(), []);
	const run = async (work: (signal: AbortSignal) => Promise<unknown>) => {
		if (running.current) return;
		running.current = true;
		setBusy(true);
		setError("");
		const active = new AbortController();
		controller.current = active;
		try {
			await withGenerationLock(projectId, () => work(active.signal));
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Speech action failed.",
			);
		} finally {
			running.current = false;
			setBusy(false);
			controller.current = null;
		}
	};
	const choice = { provider: "voice-studio" as const, engine, voice };
	const asset = assets.find(
		(item) =>
			item.id === (scene.voiceover?.assetId ?? job?.mediaId) &&
			item.type === "audio",
	);
	const clip = activeScene
		? sceneTracks(activeScene)
				.flatMap<TimelineElement>((track) => track.elements)
				.find(
					(item) =>
						item.id === scene.elementId &&
						item.storySceneId === scene.id &&
						item.type !== "audio",
				)
		: undefined;
	const timing = reviewSceneTiming(
		clip ? mediaTimeToSeconds({ time: clip.duration }) : undefined,
		asset?.duration,
	);
	return (
		<div className="flex flex-col gap-2 rounded border p-2 text-xs">
			<p className="font-medium">Scene voiceover</p>
			<section
				aria-label="Narration timing review"
				className="flex flex-col gap-1"
			>
				<p
					className={
						timing.warning ? "text-destructive" : "text-muted-foreground"
					}
				>
					{timing.message}
				</p>
				<p className="text-muted-foreground">
					Source duration comparison only. Preview placed audio to check pauses
					and alignment. This comparison does not trim or retime clips.
				</p>
			</section>
			<SceneSpeechPerformance
				scene={scene}
				version={version}
				disabled={busy || Boolean(job) || Boolean(scene.voiceover)}
			/>
			{scene.voiceover ? (
				<p role="status">
					Voiceover placed · {scene.voiceover.seconds.toFixed(2)}s measured ·{" "}
					{scene.voiceover.engine}. Preview to check alignment.
					{scene.voiceover.words
						? ` Word timings: ${scene.voiceover.words.length} words.`
						: " No word timings yet."}
				</p>
			) : (
				<>
					{!job && (
						<>
							{scene.speechPerformance?.provider === "gemini" &&
								(hosted && !geminiReady ? (
									<MissingProvider provider="gemini" />
								) : (
									<Button
										size="sm"
										disabled={
											!loaded ||
											busy ||
											Boolean(historyError) ||
											!scene.elementId
										}
										onClick={() =>
											void run(async (signal) => {
												const response = await providerFetch(
													"/api/gemini-voice",
													"gemini",
													{
														cache: "no-store",
														signal,
													},
												);
												const access = await response.json();
												if (!response.ok || !access.configured)
													throw new Error(
														access.error ??
															"Configure the local server's Gemini key first.",
													);
												await service.generateVoice(
													await service.prepareVoice({
														provider: "gemini",
														engine: "",
														voice: "",
													}),
													signal,
												);
											})
										}
									>
										Generate one Gemini voiceover
									</Button>
								))}
							{hosted ? (
								<HostedNotice feature="Voice Studio scene narration" />
							) : (
								<>
									<p className="text-muted-foreground">
										Local Voice Studio uses clean saved narration and its own
										voice selection.
									</p>
									<Button
										size="sm"
										variant="outline"
										disabled={busy || !scene.elementId}
										onClick={() =>
											void run(async (signal) => {
												const result: VoiceStudioOptions = await (
													await voiceStudioRequest({ signal })
												).json();
												setOptions(result);
												setEngine(
													result.engines.find((item) => item.id === "omnivoice")
														?.id ??
														result.engines[0]?.id ??
														"",
												);
												setVoice("default");
											})
										}
									>
										Check local voices
									</Button>
									{options && (
										<>
											<Label htmlFor={`voice-engine-${scene.id}`}>
												Local engine
											</Label>
											<select
												id={`voice-engine-${scene.id}`}
												className="bg-input w-full min-w-0 rounded-md border p-1.5 text-sm"
												value={engine}
												disabled={busy}
												onChange={(event) => {
													setEngine(event.target.value);
													setVoice("default");
												}}
											>
												{options.engines.map((item) => (
													<option key={item.id} value={item.id}>
														{item.label}
													</option>
												))}
											</select>
											<Label htmlFor={`voice-choice-${scene.id}`}>Voice</Label>
											<select
												id={`voice-choice-${scene.id}`}
												className="bg-input w-full min-w-0 rounded-md border p-1.5 text-sm"
												value={voice}
												disabled={busy}
												onChange={(event) => setVoice(event.target.value)}
											>
												<option value="default">Engine default voice</option>
												{options.voices.map((item) => (
													<option key={item.id} value={item.id}>
														{item.label}
													</option>
												))}
											</select>
											<Button
												size="sm"
												disabled={
													!loaded || busy || !engine || Boolean(historyError)
												}
												onClick={() =>
													void run(async (signal) =>
														service.generateVoice(
															await service.prepareVoice(choice),
															signal,
														),
													)
												}
											>
												Generate one local voiceover
											</Button>
										</>
									)}
								</>
							)}
						</>
					)}
					{job && (
						<p role="status">
							{job.provider === "gemini" ? "Gemini" : "Voice Studio"} ·{" "}
							{job.status === "PLACED" ? "READY" : job.status}
							{job.seconds ? ` · ${job.seconds.toFixed(2)}s measured` : ""}
						</p>
					)}
					{job && !job.mediaId && !busy && (
						<p>
							Earlier submission is pending or unconfirmed. Inspect provider
							history and Assets; no automatic retry will run.
						</p>
					)}
					{job?.mediaId && (
						<div className="flex flex-col gap-2">
							<Button
								size="sm"
								disabled={
									busy || !asset || timing.warning || job.status === "PLACING"
								}
								onClick={() =>
									void run(async (signal) =>
										service.placeVoice(
											await service.prepareVoice(choice),
											signal,
										),
									)
								}
							>
								Use voiceover in scene
							</Button>
						</div>
					)}
				</>
			)}
			{scene.media === "still" && job?.mediaId && (
				<SceneVoiceoverFit
					sceneId={scene.id}
					version={version}
					disabled={
						busy || !loaded || Boolean(historyError) || job.status === "PLACING"
					}
					available={Boolean(
						!scene.voiceover &&
							asset?.duration &&
							clip &&
							asset.duration > mediaTimeToSeconds({ time: clip.duration }),
					)}
				/>
			)}

			{asset?.url && (
				<>
					{/* biome-ignore lint/a11y/useMediaCaption: saved narration is displayed above */}
					<audio
						controls
						src={asset.url}
						aria-label={`Voiceover preview for ${scene.name ?? "scene"}`}
						className="w-full"
					/>
				</>
			)}
			{(error || historyError) && (
				<p role="alert" className="text-destructive">
					{error || historyError}
				</p>
			)}
		</div>
	);
}
