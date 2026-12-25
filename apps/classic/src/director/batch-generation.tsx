"use client";

import {
	HostedNotice,
	MissingProvider,
	useHostedTrial,
	useBrowserProviderKey,
} from "@/settings/feature-availability";

import { providerFetch } from "@/settings/browser-keys";

import { journalStorage } from "@/services/storage/local-workspace";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { useEditor } from "@/editor/use-editor";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import {
	voiceStudioRequest,
	type VoiceStudioOptions,
} from "@/ai-voice/voice-studio";
import { GEMINI_TTS_MODELS, GEMINI_VOICES } from "@/ai-voice/gemini-tts";
import type { ProductionDraft, VoiceProvider } from "@/production/contract";
import {
	defaultElevenLabsModel,
	elevenLabsRequest,
	type ElevenLabsOptions,
} from "@/elevenlabs/elevenlabs";
import { activeDraft } from "@/production/project-draft";
import {
	batchSchema,
	batchOutputKind,
	restoreGenerationBatch,
	runGenerationBatch,
	type GenerationBatch,
} from "./batch-runner";
import { withGenerationLock } from "./generation-state";
import { sceneGeneration } from "./scene-generation";
import { getEditorTools } from "./editor-tools";
import { prepareBatchDraft } from "./batch-preparation";

export function BatchGeneration({ draft }: { draft: ProductionDraft }) {
	const hosted = useHostedTrial();
	const geminiReady = useBrowserProviderKey("gemini");
	const elevenReady = useBrowserProviderKey("elevenlabs");
	const editor = useEditor(),
		projectId = useEditor(
			(e) => e.project.getActiveOrNull()?.metadata.id ?? "none",
		),
		classicSceneId = useEditor(
			(e) => e.scenes.getActiveSceneOrNull()?.id ?? "none",
		);
	const [scope, setScope] = useState("all"),
		[selected, setSelected] = useState<string[]>([]),
		[kind, setKind] = useState<"image" | "voice" | "both">("both");
	// The selected guideline's voice model is the default for new voiceovers.
	const guidelineVoice = useEditor(
		(e) =>
			e.project.getActiveOrNull()?.production?.series?.guidelineSnapshot?.voice,
	);
	const [provider, setProvider] = useState<VoiceProvider>(
			guidelineVoice?.provider === "elevenlabs" ? "elevenlabs" : "voice-studio",
		),
		[engine, setEngine] = useState("omnivoice"),
		[voice, setVoice] = useState("default");
	const [model, setModel] = useState<(typeof GEMINI_TTS_MODELS)[number]["id"]>(
			GEMINI_TTS_MODELS[0].id,
		),
		[actor, setActor] = useState("Kore"),
		[style, setStyle] = useState(
			"Warm, clear storytelling with natural breathing room.",
		);
	const [options, setOptions] = useState<VoiceStudioOptions>(),
		[elevenOptions, setElevenOptions] = useState<ElevenLabsOptions>(),
		[batch, setBatch] = useState<GenerationBatch>(),
		[busy, setBusy] = useState(false),
		[error, setError] = useState("");
	const [historyValid, setHistoryValid] = useState(false);
	// Nothing can be generated until the draft's scenes have timeline clips.
	const unplaced = draft.scenes.every(
		(scene) => !scene.elementId && scene.status === "planned",
	);
	const [progress, setProgress] = useState<string>();
	const [blocked, setBlocked] = useState<string[]>([]),
		[reviewTarget, setReviewTarget] = useState("");
	const active = useRef<AbortController | null>(null),
		working = useRef(false);
	const storage = useMemo(() => journalStorage(), []);
	const key = `opencut-batch:v1:${projectId}:${classicSceneId}:${draft.version}`;
	useEffect(() => {
		setHistoryValid(false);
		setBatch(undefined);
		setReviewTarget("");
		setError("");
		setBlocked([]);
		let disposed = false;
		void (async () => {
			try {
				const raw = await storage.getItem(key);
				if (disposed) return;
				if (raw) {
					const saved = restoreGenerationBatch(raw, {
						projectId,
						classicSceneId,
						version: draft.version,
					});
					setBatch(saved);
					setKind(batchOutputKind(saved));
					if (saved.settings) {
						const s = saved.settings;
						setProvider(s.provider);
						setEngine(s.engine);
						setVoice(s.voice);
						setModel(s.model);
						setActor(s.actor);
						setStyle(s.style);
						setScope(s.scope);
						setSelected(s.selected);
					}
					setBlocked(saved.blocked);
				}
				setHistoryValid(true);
			} catch {
				if (!disposed)
					setError(
						"Batch history could not be read. Inspect scene jobs before starting another batch.",
					);
			}
		})();
		const stop = () =>
			active.current?.abort(
				new Error(
					"Stopped. Provider jobs already submitted may continue; no new jobs will start.",
				),
			);
		window.addEventListener("pagehide", stop);
		return () => {
			disposed = true;
			stop();
			window.removeEventListener("pagehide", stop);
		};
	}, [key, projectId, classicSceneId, draft.version, storage]);
	const persist = async (next: GenerationBatch) => {
		await storage.setItem(key, JSON.stringify(batchSchema.parse(next)));
		setBatch(next);
	};
	const current = () => {
		const project = editor.project.getActiveOrNull(),
			currentDraft = activeDraft(project?.production);
		if (
			project?.metadata.id !== projectId ||
			editor.scenes.getActiveSceneOrNull()?.id !== classicSceneId ||
			currentDraft?.version !== draft.version
		)
			throw new Error(
				"The project, timeline or draft changed. Open its own batch review.",
			);
		return { project, draft: currentDraft };
	};
	const run = async (work: () => Promise<void>) => {
		if (working.current) return;
		working.current = true;
		setBusy(true);
		setError("");
		try {
			await withGenerationLock(projectId, work);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Batch action failed.");
		} finally {
			working.current = false;
			setBusy(false);
			active.current = null;
		}
	};
	const review = async (unfinished = false) => {
		if (!historyValid)
			throw new Error(
				"Resolve the batch history error before starting another review.",
			);
		setReviewTarget("");
		setBlocked([]);
		const settings =
			unfinished && batch?.settings
				? batch.settings
				: {
						kind:
							unfinished && batch
								? batchOutputKind(batch)
								: hosted
									? "voice"
									: kind,
						provider:
							hosted && provider === "voice-studio" ? "gemini" : provider,
						engine,
						voice,
						model,
						actor,
						style,
						scope: scope as "all" | "selected",
						selected,
					};
		const outputKind = settings.kind;
		if (
			hosted &&
			(outputKind !== "voice" || settings.provider === "voice-studio")
		)
			throw new Error(
				"Choose Gemini or ElevenLabs voiceovers for the hosted batch.",
			);
		const ids =
			unfinished && batch
				? [
						...new Set([
							...batch.items
								.filter((item) => !["done", "skipped"].includes(item.status))
								.map((item) => item.plan.sceneId),
							...batch.blockedSceneIds,
						]),
					]
				: scope === "all"
					? draft.scenes.map((scene) => scene.id)
					: selected;
		if (!ids.length) throw new Error("Choose at least one scene to review.");
		let { project } = current();
		if (!project.production) throw new Error("Save a draft first.");
		const next = prepareBatchDraft(
			project.production,
			ids,
			outputKind,
			settings,
		);
		if (next !== project.production) {
			editor.command.execute({ command: new UpdateProductionCommand(next) });
			await editor.save.flush({ throwOnError: true });
		}
		project = current().project;
		const items: GenerationBatch["items"] = [],
			problems: string[] = [],
			blockedSceneIds: string[] = [];
		for (const sceneId of ids) {
			for (const output of outputKind === "both"
				? (["image", "voice"] as const)
				: [outputKind]) {
				try {
					const service = sceneGeneration(editor, {
						projectId,
						classicSceneId,
						version: draft.version,
						sceneId,
					});
					const plan =
						output === "image"
							? await service.prepareImage(unfinished)
							: await service.prepareVoice(
									{
										provider: settings.provider,
										engine: settings.engine,
										voice: settings.voice,
									},
									unfinished,
								);
					items.push({
						plan,
						status: plan.mode === "skip" ? "skipped" : "queued",
						message:
							plan.mode === "skip"
								? "No new output needed"
								: plan.mode === "reuse"
									? "Reuse existing result"
									: "New generation",
					});
				} catch (cause) {
					const name =
						draft.scenes.find((scene) => scene.id === sceneId)?.name ?? "Scene";
					problems.push(
						`${name} · ${output}: ${cause instanceof Error ? cause.message : "Unavailable"}`,
					);
					blockedSceneIds.push(sceneId);
				}
			}
		}
		if (
			items.some(
				(item) =>
					item.plan.kind === "voice" &&
					item.plan.mode === "generate" &&
					item.plan.provider === "voice-studio",
			)
		) {
			const found: VoiceStudioOptions = await (
				await voiceStudioRequest()
			).json();
			setOptions(found);
			if (
				!found.engines.some((item) => item.id === settings.engine) ||
				!(
					settings.voice === "default" ||
					found.voices.some((item) => item.id === settings.voice)
				)
			)
				throw new Error(
					"Choose an available local engine and voice, then review again.",
				);
		}
		if (
			items.some(
				(item) =>
					item.plan.kind === "voice" &&
					item.plan.mode === "generate" &&
					item.plan.provider === "elevenlabs",
			)
		) {
			const found: ElevenLabsOptions = await (
				await elevenLabsRequest({ cache: "no-store" })
			).json();
			setElevenOptions(found);
			if (
				!found.models.some((item) => item.id === settings.engine) ||
				!found.voices.some((item) => item.id === settings.voice)
			)
				throw new Error(
					"Load ElevenLabs voices and choose a model and voice, then review again.",
				);
		}
		if (
			items.some(
				(item) =>
					item.plan.kind === "voice" &&
					item.plan.mode === "generate" &&
					item.plan.provider === "gemini",
			)
		) {
			const configured = await providerFetch("/api/gemini-voice", "gemini", {
				cache: "no-store",
			});
			const access = await configured.json();
			if (!configured.ok || !access.configured)
				throw new Error(
					access.error ??
						"Configure the local Gemini key before reviewing speech generation.",
				);
		}
		current();
		const nextBatch: GenerationBatch = {
			id: crypto.randomUUID(),
			projectId,
			classicSceneId,
			version: draft.version,
			status: "review",
			createdAt: Date.now(),
			settings,
			items,
			blocked: problems,
			blockedSceneIds: [...new Set(blockedSceneIds)],
		};
		await persist(nextBatch);
		setBlocked(problems);
		setReviewTarget(JSON.stringify(getEditorTools(editor).target()));
	};
	const start = async () => {
		if (!batch || !reviewTarget || batch.status !== "review")
			throw new Error("Review unfinished work before starting or resuming.");
		const tools = getEditorTools(editor);
		let expected = reviewTarget;
		const assertCurrent = () => {
			current();
			if (JSON.stringify(tools.target()) !== expected)
				throw new Error(
					"The editor changed since review. Stop and review unfinished work again.",
				);
		};
		assertCurrent();
		const controller = new AbortController();
		active.current = controller;
		await runGenerationBatch(
			batch,
			{
				save: persist,
				assertCurrent,
				execute: async (plan, progress) => {
					await sceneGeneration(editor, {
						projectId,
						classicSceneId,
						version: draft.version,
						sceneId: plan.sceneId,
					}).execute(plan, controller.signal, progress);
					expected = JSON.stringify(tools.target());
				},
			},
			controller.signal,
		);
		setReviewTarget("");
	};
	const changed = () => {
		setReviewTarget("");
	};
	const credits =
		batch?.items.reduce((sum, item) => sum + item.plan.credits, 0) ?? 0;
	const newCount =
			batch?.items.filter((item) => item.plan.mode === "generate").length ?? 0,
		reuseCount =
			batch?.items.filter((item) => item.plan.mode === "reuse").length ?? 0;
	const shownProvider =
		hosted && provider === "voice-studio" ? "gemini" : provider;
	const missingVoiceKey =
		hosted && (shownProvider === "elevenlabs" ? !elevenReady : !geminiReady);
	return (
		<details className="rounded-md border p-2">
			<summary className="cursor-pointer text-sm font-medium focus-visible:outline focus-visible:outline-ring">
				Generate scenes{busy ? " · Working…" : ""}
			</summary>
			<div className="mt-3 flex min-w-0 flex-col gap-3 text-xs">
				<fieldset disabled={busy} className="flex min-w-0 flex-col gap-2">
					<Label htmlFor="batch-scope">Scenes</Label>
					<select
						id="batch-scope"
						className="bg-input w-full rounded-md border p-1.5 text-sm"
						value={scope}
						onChange={(event) => {
							setScope(event.target.value);
							changed();
						}}
					>
						<option value="all">All scenes · missing outputs only</option>
						<option value="selected">Selected scenes</option>
					</select>
					{scope === "selected" && (
						<div className="max-h-40 space-y-2 overflow-y-auto rounded border p-2">
							{draft.scenes.map((scene, index) => (
								<label
									key={scene.id}
									className="flex cursor-pointer items-start gap-2"
								>
									<input
										type="checkbox"
										checked={selected.includes(scene.id)}
										onChange={(event) => {
											setSelected((ids) =>
												event.target.checked
													? [...ids, scene.id]
													: ids.filter((id) => id !== scene.id),
											);
											changed();
										}}
										className="mt-0.5"
									/>
									<span>
										{index + 1}. {scene.name ?? "Scene"}
									</span>
								</label>
							))}
						</div>
					)}
					<Label htmlFor="batch-outputs">Generate</Label>
					<select
						id="batch-outputs"
						className="bg-input w-full rounded-md border p-1.5 text-sm"
						value={hosted ? "voice" : kind}
						onChange={(event) => {
							setKind(event.target.value as typeof kind);
							changed();
						}}
					>
						<option value="both" disabled={hosted}>
							Images and voiceovers
						</option>
						<option value="image" disabled={hosted}>
							Images only
						</option>
						<option value="voice">Voiceovers only</option>
					</select>
					{(hosted || kind !== "image") && (
						<>
							<Label htmlFor="batch-provider">New voiceovers</Label>
							<select
								id="batch-provider"
								className="bg-input w-full rounded-md border p-1.5 text-sm"
								value={shownProvider}
								onChange={(event) => {
									setProvider(event.target.value as typeof provider);
									changed();
								}}
							>
								<option value="voice-studio" disabled={hosted}>
									Local Voice Studio
								</option>
								<option value="elevenlabs">ElevenLabs</option>
								<option value="gemini">
									Gemini · use saved performances first
								</option>
							</select>
							{hosted && shownProvider === "elevenlabs" && !elevenReady ? (
								<MissingProvider provider="elevenlabs" />
							) : hosted && shownProvider === "gemini" && !geminiReady ? (
								<MissingProvider provider="gemini" />
							) : shownProvider === "elevenlabs" ? (
								<>
									<Button
										variant="outline"
										size="sm"
										onClick={() =>
											void run(async () => {
												const result: ElevenLabsOptions = await (
													await elevenLabsRequest({ cache: "no-store" })
												).json();
												setElevenOptions(result);
												const pick = <T extends { id: string }>(
													items: T[],
													...ids: (string | undefined)[]
												) =>
													ids.find((id) =>
														items.some((item) => item.id === id),
													);
												setEngine(
													pick(result.models, guidelineVoice?.model, engine) ??
														defaultElevenLabsModel(result.models),
												);
												setVoice(
													pick(result.voices, guidelineVoice?.voiceId, voice) ??
														result.voices[0]?.id ??
														"",
												);
												changed();
											})
										}
									>
										Load ElevenLabs voices
									</Button>
									{elevenOptions ? (
										<>
											<Label htmlFor="batch-eleven-model">Model</Label>
											<select
												id="batch-eleven-model"
												value={engine}
												onChange={(event) => {
													setEngine(event.target.value);
													changed();
												}}
												className="bg-input w-full rounded-md border p-1.5 text-sm"
											>
												{elevenOptions.models.map((item) => (
													<option key={item.id} value={item.id}>
														{item.name}
													</option>
												))}
											</select>
											<Label htmlFor="batch-eleven-voice">Voice</Label>
											<select
												id="batch-eleven-voice"
												value={voice}
												onChange={(event) => {
													setVoice(event.target.value);
													changed();
												}}
												className="bg-input w-full rounded-md border p-1.5 text-sm"
											>
												{elevenOptions.voices.map((item) => (
													<option key={item.id} value={item.id}>
														{item.name}
														{item.category ? ` · ${item.category}` : ""}
													</option>
												))}
											</select>
											<p>
												Uses your ElevenLabs credits. Scenes with a saved
												ElevenLabs performance script send it (with its audio
												tags) when the model reads tags; other scenes send the
												clean narration. Review shows each scene before anything
												is generated.
											</p>
										</>
									) : (
										<p>Load your ElevenLabs models and voices to choose one.</p>
									)}
								</>
							) : shownProvider === "voice-studio" ? (
								<>
									<Button
										variant="outline"
										size="sm"
										onClick={() =>
											void run(async () => {
												const result: VoiceStudioOptions = await (
													await voiceStudioRequest()
												).json();
												setOptions(result);
												setEngine(
													result.engines.find((item) => item.id === engine)
														?.id ??
														result.engines[0]?.id ??
														"",
												);
												changed();
											})
										}
									>
										Load local voices
									</Button>
									{options ? (
										<>
											<Label htmlFor="batch-engine">Engine</Label>
											<select
												id="batch-engine"
												value={engine}
												onChange={(event) => {
													setEngine(event.target.value);
													changed();
												}}
												className="bg-input w-full rounded-md border p-1.5 text-sm"
											>
												{options.engines.map((item) => (
													<option key={item.id} value={item.id}>
														{item.label}
													</option>
												))}
											</select>
											<Label htmlFor="batch-voice">Voice</Label>
											<select
												id="batch-voice"
												value={voice}
												onChange={(event) => {
													setVoice(event.target.value);
													changed();
												}}
												className="bg-input w-full rounded-md border p-1.5 text-sm"
											>
												<option value="default">Engine default voice</option>
												{options.voices.map((item) => (
													<option key={item.id} value={item.id}>
														{item.label}
													</option>
												))}
											</select>
										</>
									) : (
										<p>
											Default: OmniVoice / engine default voice. Review checks
											availability.
										</p>
									)}
								</>
							) : (
								<>
									<p>
										Scenes with a saved actor/style keep them. These defaults
										apply only where none was saved.
									</p>
									<Label htmlFor="batch-model">Default model</Label>
									<select
										id="batch-model"
										value={model}
										onChange={(event) => {
											setModel(event.target.value as typeof model);
											changed();
										}}
										className="bg-input w-full rounded-md border p-1.5 text-sm"
									>
										{GEMINI_TTS_MODELS.map((item) => (
											<option key={item.id} value={item.id}>
												{item.label}
											</option>
										))}
									</select>
									<Label htmlFor="batch-actor">Default voice actor</Label>
									<select
										id="batch-actor"
										value={actor}
										onChange={(event) => {
											setActor(event.target.value);
											changed();
										}}
										className="bg-input w-full rounded-md border p-1.5 text-sm"
									>
										{GEMINI_VOICES.map((item) => (
											<option key={item} value={item}>
												{item}
											</option>
										))}
									</select>
									<Label htmlFor="batch-style">Default delivery style</Label>
									<Input
										id="batch-style"
										value={style}
										maxLength={1000}
										onChange={(event) => {
											setStyle(event.target.value);
											changed();
										}}
									/>
								</>
							)}
						</>
					)}
					{hosted ? (
						<HostedNotice feature="OpenArt batch images and Voice Studio batch narration" />
					) : (
						<p>
							Images use Nano Banana Pro and the saved references. Missing image
							prompts are prepared from saved visual directions. This review can
							save missing prompts/performance, but submits no generation.
						</p>
					)}
					<Button
						size="sm"
						variant="outline"
						disabled={!historyValid || missingVoiceKey}
						onClick={() => void run(() => review())}
					>
						Review batch
					</Button>
				</fieldset>
				{batch && (
					<>
						<p role="status" className="font-medium">
							Batch ·{" "}
							{batch.status === "complete" &&
							(blocked.length ||
								batch.items.some((item) => item.status === "failed"))
								? "Finished with items needing review"
								: batch.status}{" "}
							·{" "}
							{
								batch.items.filter((item) =>
									["done", "skipped"].includes(item.status),
								).length
							}
							/{batch.items.length} outputs finished
						</p>
						<p>
							{newCount} new · {reuseCount} existing results to reuse ·{" "}
							{credits} OpenArt list credits reviewed. Local speech uses local
							inference; Gemini uses project quota/billing and has no fixed API
							quote.
						</p>
						{batch.items.some(
							(item) =>
								item.plan.provider === "gemini" &&
								item.plan.mode === "generate",
						) && (
							<a
								className="underline"
								href="https://ai.google.dev/gemini-api/docs/pricing#gemini-3.8-flash-tts"
								target="_blank"
								rel="noreferrer"
							>
								Review Gemini pricing
							</a>
						)}
						<p>
							Speech longer than its scene is placed in full and overlaps the
							next scene until you adjust scene lengths. Nothing is trimmed or
							automatically retimed. Closing the editor stops this runner;
							submitted provider jobs may continue.
						</p>
						{batch.items.map((item) => (
							<div key={item.plan.id} className="rounded border p-2">
								<p className="font-medium break-words">
									{item.plan.name} · {item.plan.kind} · {item.status}
								</p>
								<p className="text-muted-foreground break-words">
									{item.plan.provider}
									{item.plan.voice
										? ` · ${item.plan.voice.engine} / ${item.plan.voice.voice}`
										: ""}{" "}
									· {item.message}
								</p>
							</div>
						))}
						{reviewTarget && batch.status === "review" && (
							<Button
								size="sm"
								disabled={
									busy || !batch.items.some((item) => item.plan.mode !== "skip")
								}
								onClick={() => void run(start)}
							>
								Generate {newCount} new · reuse {reuseCount} · up to {credits}{" "}
								credits
								{batch.items.some(
									(item) =>
										item.plan.provider === "gemini" &&
										item.plan.mode === "generate",
								)
									? " + Gemini usage"
									: ""}
							</Button>
						)}
						{!busy &&
							!unplaced &&
							(batch.blocked.length > 0 ||
								batch.items.some(
									(item) => !["done", "skipped"].includes(item.status),
								)) && (
								<Button
									size="sm"
									variant="outline"
									disabled={!historyValid}
									onClick={() => void run(() => review(true))}
								>
									Review unfinished
								</Button>
							)}
					</>
				)}
				{busy && active.current && (
					<Button
						size="sm"
						variant="outline"
						onClick={() =>
							active.current?.abort(new Error("Stopped by creator"))
						}
					>
						Stop batch
					</Button>
				)}
				{progress && (
					<p role="status" className="font-medium">
						{progress}
					</p>
				)}
				{unplaced && (
					<div role="status" className="space-y-2 rounded border p-2">
						<p className="font-medium">
							Place the scenes on the timeline first
						</p>
						<p>
							None of the {draft.scenes.length} scenes has a clip yet, so no
							image or voiceover can be generated. Placing adds one blank clip
							per scene at its estimated duration; one undo removes them.
						</p>
						<Button
							size="sm"
							disabled={busy}
							onClick={() =>
								void run(async () => {
									setProgress(`Placing ${draft.scenes.length} scenes…`);
									try {
										const tools = getEditorTools(editor);
										const result = await tools.dispatch({
											id: crypto.randomUUID(),
											name: "place_draft",
											target: tools.target(),
											args: { version: draft.version },
										});
										if (result.error) throw new Error(result.error);
										await editor.save.flush({ throwOnError: true });
										setBlocked([]);
										// Replace the pre-placement review; reviewing never generates or charges.
										setProgress("Reviewing the batch…");
										await review(false);
									} finally {
										setProgress(undefined);
									}
								})
							}
						>
							Place {draft.scenes.length} scenes
						</Button>
					</div>
				)}
				{blocked.length > 0 && (
					<details role="status" className="space-y-2" open={!unplaced}>
						<summary className="cursor-pointer font-medium">
							Needs preparation / review · {blocked.length}
						</summary>
						{blocked.map((problem) => (
							<p key={problem} className="break-words">
								{problem}
							</p>
						))}
					</details>
				)}
				{error && (
					<p role="alert" className="text-destructive">
						{error}
					</p>
				)}
			</div>
		</details>
	);
}
