import { journalStorage } from "@/services/storage/local-workspace";
import { z } from "zod";
import type { EditorCore } from "@/core";
import type {
	ProductionDraft,
	StoryScene,
	VoiceProvider,
} from "@/production/contract";
import { activeDraft } from "@/production/project-draft";
import { processMediaAssets } from "@/media/processing";
import { voiceStudioRequest } from "@/ai-voice/voice-studio";
import { generateServerSpeech } from "@/ai-voice/gemini-tts";
import {
	ELEVENLABS_SPEED,
	elevenLabsRequest,
	usesAudioTags,
} from "@/elevenlabs/elevenlabs";
import { getEditorTools } from "./editor-tools";
import { openArtImage } from "./series-context";
import { sceneSpeech, validatePerformance } from "./voiceover-plan";
import {
	imageJobSchema,
	voiceJobSchema,
	voiceJobKey,
	readGenerationJob,
	saveGenerationJob,
	type ImageJob,
	type VoiceJob,
} from "./generation-state";
import { reviewedImageQuote, type OutputPlan } from "./batch-runner";
import { narrationText } from "@/production/draft";
import { type WordTiming, wordTimingsSchema } from "@/production/contract";

const timedSpeechSchema = z.object({
	audioBase64: z.string().min(1),
	words: wordTimingsSchema,
});

function base64Audio(base64: string, type: string) {
	const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
	return new Blob([bytes], { type });
}

export type GenerationScope = {
	projectId: string;
	classicSceneId: string;
	version: number;
	sceneId: string;
};
export type VoiceChoice = {
	provider: VoiceProvider;
	engine: string;
	voice: string;
};
/** The project references the scene's latest prompt was prepared with and that are still selected. */
export function promptReferences<T extends { id: string }>(
	scene: StoryScene,
	references: T[] = [],
) {
	const ids = scene.prompts.at(-1)?.referenceIds ?? [];
	return references.filter((item) => ids.includes(item.id));
}
/** OpenArt links a reference to the prompt by `@<id>`; name any reference the prompt and guidance do not mention yet. */
export function referenceMentions(
	prompt: { text: string; guidance?: string },
	references: { id: string; label: string }[],
) {
	const written = `${prompt.text}\n${prompt.guidance ?? ""}`;
	const unnamed = references.filter((item) => !written.includes(`@${item.id}`));
	return references.length > 1 && unnamed.length
		? `Reference images: ${unnamed.map((item) => `@${item.id} (${item.label})`).join("; ")}.`
		: undefined;
}
export function imageJobKey(
	scope: GenerationScope,
	scene: StoryScene,
	draft: Pick<ProductionDraft, "version"> & {
		brief: Pick<ProductionDraft["brief"], "ratio">;
	},
	referenceIds: string[] = [],
) {
	// One reference keeps the original key, so existing jobs are recognised.
	return `opencut-image:v1:${scope.projectId}:${scope.classicSceneId}:${scene.id}:${scene.prompts.at(-1)?.id ?? "none"}:${draft.version}:${draft.brief.ratio}:${referenceIds.join("+") || "none"}`;
}
const geminiPerformance = (scene: StoryScene) =>
	scene.speechPerformance?.provider === "gemini"
		? scene.speechPerformance
		: undefined;
/** A tagged ElevenLabs script is used only with a model that reads [audio tags]; others get the clean narration. */
const elevenLabsPerformance = (
	scene: StoryScene,
	choice: { provider: VoiceProvider; engine: string },
) =>
	choice.provider === "elevenlabs" &&
	scene.speechPerformance?.provider === "elevenlabs" &&
	usesAudioTags(choice.engine)
		? scene.speechPerformance
		: undefined;
export function sceneGeneration(editor: EditorCore, scope: GenerationScope) {
	const storage = journalStorage();
	const context = () => {
		const project = editor.project.getActiveOrNull();
		if (
			project?.metadata.id !== scope.projectId ||
			editor.scenes.getActiveSceneOrNull()?.id !== scope.classicSceneId
		)
			throw new Error(
				"The project or active scene changed. Review the batch again.",
			);
		const draft = activeDraft(project.production),
			scene = draft?.scenes.find((item) => item.id === scope.sceneId);
		if (!draft || draft.version !== scope.version || !scene)
			throw new Error("The draft or scene changed. Review the batch again.");
		return {
			project,
			draft,
			scene,
			references: promptReferences(
				scene,
				project.production?.series?.references,
			),
		};
	};
	const fingerprint = (kind: "image" | "voice") => {
		const { draft, scene, references } = context();
		return JSON.stringify(
			kind === "image"
				? [
						scope,
						draft.brief.ratio,
						scene.visual,
						scene.setting,
						scene.characters,
						scene.prompts.at(-1),
						references,
					]
				: [
						scope,
						draft.narration.filter((item) =>
							scene.narrationSegmentIds.includes(item.id),
						),
						scene.speechPerformance,
					],
		);
	};
	const assertPlan = (plan: OutputPlan) => {
		context();
		if (plan.fingerprint !== fingerprint(plan.kind))
			throw new Error(
				"The reviewed source changed. Prepare a fresh batch review.",
			);
	};
	const keys = () => {
		const { scene, draft, references } = context();
		return {
			image: imageJobKey(
				scope,
				scene,
				draft,
				references.map((item) => item.id),
			),
			voice: voiceJobKey(scope),
		};
	};
	const image = () => readGenerationJob(keys().image, imageJobSchema, storage);
	const voice = () => readGenerationJob(keys().voice, voiceJobSchema, storage);
	const saveImage = (job: ImageJob) =>
		saveGenerationJob(keys().image, job, storage);
	const saveVoice = (job: VoiceJob) =>
		saveGenerationJob(keys().voice, job, storage);
	const base = (
		kind: "image" | "voice",
		mode: OutputPlan["mode"],
		provider: string,
	): OutputPlan => ({
		id: `${scope.sceneId}:${kind}`,
		sceneId: scope.sceneId,
		name: context().scene.name ?? "Scene",
		kind,
		provider,
		mode,
		key: keys()[kind],
		fingerprint: fingerprint(kind),
		credits: 0,
	});
	const prepareImage = async (retry = false): Promise<OutputPlan> => {
		const job = await image();
		const { scene, draft, references } = context();
		if (scene.acceptedAssetId) return base("image", "skip", "OpenArt");
		if (!scene.elementId)
			throw new Error("Place the scene clips before generating images.");
		if (scene.media !== "still")
			throw new Error(
				"This batch supports still illustrations only; other scene media were preserved.",
			);
		if (job?.placement === "placing")
			throw new Error(
				"An earlier image placement is unconfirmed. Inspect the timeline first.",
			);
		const failed = job && ["FAILED", "CANCELLED"].includes(job.status);
		if (job?.attempted && !failed) {
			if (!job.historyId && !job.mediaId)
				throw new Error(
					"Earlier image submission is unconfirmed. Inspect OpenArt history; no duplicate will be submitted.",
				);
			return base("image", "reuse", "OpenArt");
		}
		if (failed && !retry)
			throw new Error(
				"The provider confirmed this image failed. Use Review unfinished to explicitly review a new attempt and charge.",
			);
		const prompt = scene.prompts.at(-1);
		if (!prompt || !references.length)
			throw new Error(
				"Prepare a current illustration prompt and select its series reference first.",
			);
		const source = base("image", "generate", "OpenArt · Nano Banana Pro");
		const rawKey = failed && retry ? crypto.randomUUID() : source.key;
		const quoteKey = Array.from(
			new Uint8Array(
				await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawKey)),
			),
		)
			.map((b) => b.toString(16).padStart(2, "0"))
			.join("");
		const quote = z
			.object({ quoteId: z.string(), credits: z.number().nonnegative() })
			.parse(
				await openArtImage({
					action: "image_quote",
					key: quoteKey,
					prompt: [
						prompt.text,
						prompt.guidance,
						referenceMentions(prompt, references),
					]
						.filter(Boolean)
						.join("\n\n"),
					ratio:
						draft.brief.ratio === "9:16" || draft.brief.ratio === "1:1"
							? draft.brief.ratio
							: "16:9",
					references,
					projectId:
						context().project.production?.series?.guidelineSnapshot
							?.openartProjectId,
				}),
			);
		assertPlan(source);
		return {
			...source,
			quoteId: quote.quoteId,
			credits: quote.credits,
			...(failed ? { retry: true } : {}),
		};
	};
	const startImage = async (plan: OutputPlan, signal?: AbortSignal) => {
		assertPlan(plan);
		signal?.throwIfAborted();
		const prior = await image();
		if (
			prior?.attempted &&
			!(plan.retry && ["FAILED", "CANCELLED"].includes(prior.status))
		)
			return prior;
		if (!plan.quoteId)
			throw new Error("Review the image quote before submission.");
		if (prior)
			await saveGenerationJob(
				`${plan.key}:previous:${prior.quoteId}`,
				prior,
				storage,
			);
		const next: ImageJob = {
			quoteId: plan.quoteId,
			attempted: true,
			status: "SUBMITTING",
		};
		await saveImage(next);
		try {
			assertPlan(plan);
			signal?.throwIfAborted();
			const result = z
				.object({ historyId: z.string(), status: z.string() })
				.parse(
					await openArtImage(
						{ action: "image_start", quoteId: plan.quoteId },
						signal,
					),
				);
			const saved = { ...next, ...result };
			await saveImage(saved);
			return saved;
		} catch (cause) {
			await saveImage({ ...next, status: "UNCONFIRMED" });
			throw cause;
		}
	};
	const checkImage = async (signal?: AbortSignal) => {
		const job = await image();
		if (!job?.historyId) throw new Error("No existing image job to check.");
		const result = z
			.object({
				status: z.string(),
				pollAfterSeconds: z.number(),
				imageUrl: z.string().optional(),
				error: z.string().optional(),
			})
			.parse(
				await openArtImage(
					{ action: "image_check", historyId: job.historyId },
					signal,
				),
			);
		const saved = {
			...job,
			status: result.status,
			pollAfterSeconds: Math.max(5, result.pollAfterSeconds),
			...(result.imageUrl ? { imageUrl: result.imageUrl } : {}),
		};
		await saveImage(saved);
		if (result.error) throw new Error(result.error);
		return {
			job: saved,
			pollAfterSeconds: Math.max(5, result.pollAfterSeconds),
		};
	};
	const importFile = async (
		blob: Blob,
		name: string,
		type: "image" | "audio",
		signal?: AbortSignal,
	) => {
		if (!blob.size || blob.size > 20_000_000)
			throw new Error("The generated asset must be nonempty and under 20 MB.");
		const processed = await processMediaAssets({
			files: [new File([blob], name, { type: blob.type })],
		});
		signal?.throwIfAborted();
		context();
		if (processed.length !== 1 || processed[0].type !== type)
			throw new Error("The editor could not read the generated asset.");
		const asset = await editor.media.addMediaAsset({
			projectId: scope.projectId,
			asset: processed[0],
		});
		if (!asset)
			throw new Error("Asset storage failed; no timeline edit was made.");
		return asset;
	};
	const dispatch = async (
		name: "place_scene_image" | "place_scene_voiceover",
		args: Record<string, unknown>,
		target: ReturnType<ReturnType<typeof getEditorTools>["target"]>,
	) => {
		const receipt = await getEditorTools(editor).dispatch({
			id: crypto.randomUUID(),
			name,
			args,
			target,
		});
		if (receipt.error) throw new Error(receipt.error);
		await editor.save.flush({ throwOnError: true });
	};
	const placeImage = async (plan: OutputPlan, signal?: AbortSignal) => {
		assertPlan(plan);
		signal?.throwIfAborted();
		const { scene } = context();
		if (scene.acceptedAssetId) return;
		let job = await image();
		if (!job || job.placement === "placing")
			throw new Error(
				"Image placement needs timeline inspection before continuing.",
			);
		const target = getEditorTools(editor).target();
		if (
			!job.mediaId ||
			!editor.media.getAssets().some((item) => item.id === job?.mediaId)
		) {
			if (!job.imageUrl || !job.historyId)
				throw new Error("The image is not complete yet.");
			const response = await fetch("/api/director/openart", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({
					action: "image_download",
					historyId: job.historyId,
				}),
				signal,
			});
			if (!response.ok)
				throw new Error("Could not download the existing image result.");
			const blob = await response.blob();
			if (!["image/png", "image/jpeg", "image/webp"].includes(blob.type))
				throw new Error("Unsupported image format.");
			const asset = await importFile(
				blob,
				`${scene.name ?? "Illustration"}.png`,
				"image",
				signal,
			);
			job = { ...job, mediaId: asset.id };
			await saveImage(job);
		}
		assertPlan(plan);
		signal?.throwIfAborted();
		await saveImage({ ...job, placement: "placing" });
		try {
			assertPlan(plan);
			signal?.throwIfAborted();
			await dispatch(
				"place_scene_image",
				{
					version: scope.version,
					sceneId: scope.sceneId,
					mediaId: job.mediaId,
					promptId: scene.prompts.at(-1)?.id,
				},
				target,
			);
			await saveImage({ ...job, placement: "placed" });
		} catch (cause) {
			if (!context().scene.acceptedAssetId) await saveImage(job);
			throw cause;
		}
	};
	const prepareVoice = async (
		choice: VoiceChoice,
		retryUnconfirmed = false,
	): Promise<OutputPlan> => {
		const job = await voice();
		const { project, draft, scene } = context();
		if (scene.voiceover) return base("voice", "skip", scene.voiceover.provider);
		if (
			draft.brief.audioMode === "none" ||
			!narrationText(draft, scene.narrationSegmentIds).trim()
		)
			return base("voice", "skip", "No spoken narration");
		const speech = sceneSpeech(
			project.production,
			scope.version,
			scope.sceneId,
		);
		if (job) {
			if (job.text !== speech.text)
				throw new Error(
					"Existing audio belongs to different narration. Inspect it before regenerating.",
				);
			if (!job.mediaId && retryUnconfirmed)
				return {
					...base("voice", "generate", choice.provider),
					retry: true,
					voice:
						choice.provider === "gemini"
							? {
									provider: "gemini",
									engine: geminiPerformance(scene)?.model ?? choice.engine,
									voice: geminiPerformance(scene)?.voice ?? choice.voice,
								}
							: choice,
				};
			if (!job.mediaId || job.status === "PLACING")
				throw new Error(
					"Earlier voice submission/placement is unconfirmed. Inspect Assets; no duplicate will be generated.",
				);
			return {
				...base("voice", "reuse", job.provider),
				voice: { provider: job.provider, engine: job.engine, voice: job.voice },
			};
		}
		if (choice.provider === "gemini") {
			const performance = geminiPerformance(scene);
			if (!performance)
				throw new Error(
					scene.speechPerformance
						? "This scene's performance script is for ElevenLabs. Choose ElevenLabs or save a Gemini performance."
						: "Save the scene's Gemini actor and performance first.",
				);
			validatePerformance(speech.text, performance);
			return {
				...base("voice", "generate", "gemini"),
				voice: {
					provider: "gemini",
					engine: performance.model,
					voice: performance.voice,
				},
			};
		}
		const tagged = elevenLabsPerformance(scene, choice);
		if (tagged) validatePerformance(speech.text, tagged);
		return { ...base("voice", "generate", choice.provider), voice: choice };
	};
	const generateVoice = async (plan: OutputPlan, signal?: AbortSignal) => {
		assertPlan(plan);
		signal?.throwIfAborted();
		const existing = await voice();
		if (existing && !plan.retry) return existing;
		const { project, scene } = context(),
			speech = sceneSpeech(project.production, scope.version, scope.sceneId),
			choice = plan.voice;
		if (!choice) throw new Error("Review the voice settings first.");
		const performance =
			choice.provider === "gemini"
				? geminiPerformance(scene)
				: elevenLabsPerformance(scene, choice);
		if (choice.provider === "gemini" && !performance)
			throw new Error("Speech performance is missing.");
		const next: VoiceJob = {
			status: "GENERATING",
			text: speech.text,
			...choice,
			...(performance ? { performance } : {}),
		};
		await saveVoice(next);
		try {
			assertPlan(plan);
			signal?.throwIfAborted();
			let words: WordTiming[] | undefined;
			const blob =
				performance?.provider === "gemini"
					? await generateServerSpeech({
							text: performance.script,
							style: performance.style,
							model: performance.model,
							voice: performance.voice,
							signal,
						})
					: choice.provider === "elevenlabs"
						? await (async () => {
								const timed = timedSpeechSchema.parse(
									await (
										await elevenLabsRequest({
											method: "POST",
											headers: { "Content-Type": "application/json" },
											body: JSON.stringify({
												text:
													performance?.provider === "elevenlabs"
														? performance.script
														: speech.text,
												voiceId: choice.voice,
												modelId: choice.engine,
												speed: ELEVENLABS_SPEED.default,
												timestamps: true,
											}),
											signal,
										})
									).json(),
								);
								words = timed.words;
								return base64Audio(timed.audioBase64, "audio/mpeg");
							})()
						: await (
								await voiceStudioRequest({
									method: "POST",
									headers: { "Content-Type": "application/json" },
									body: JSON.stringify({
										text: speech.text,
										engine: choice.engine,
										voice: choice.voice,
									}),
									signal,
								})
							).blob();
			// ElevenLabs returns MP3; Voice Studio and Gemini return WAV.
			const mp3 = choice.provider === "elevenlabs";
			if (
				!(
					mp3 ? ["audio/mpeg"] : ["audio/wav", "audio/x-wav", "audio/wave"]
				).includes(blob.type)
			)
				throw new Error(
					`The speech provider did not return ${mp3 ? "MP3" : "WAV"} audio.`,
				);
			assertPlan(plan);
			const asset = await importFile(
				blob,
				`${scene.name ?? "Scene"} · Voiceover.${mp3 ? "mp3" : "wav"}`,
				"audio",
				signal,
			);
			if (!asset.duration || !Number.isFinite(asset.duration))
				throw new Error("Could not measure generated speech.");
			const saved = {
				...next,
				status: "READY" as const,
				mediaId: asset.id,
				seconds: asset.duration,
				...(words ? { words } : {}),
			};
			await saveVoice(saved);
			return saved;
		} catch (cause) {
			await saveVoice({ ...next, status: "UNCONFIRMED" });
			throw cause;
		}
	};
	const placeVoice = async (plan: OutputPlan, signal?: AbortSignal) => {
		assertPlan(plan);
		signal?.throwIfAborted();
		if (context().scene.voiceover) return;
		const target = getEditorTools(editor).target();
		const job = await voice();
		if (!job?.mediaId || job.status === "PLACING")
			throw new Error("Inspect the earlier audio placement before continuing.");
		if (
			!editor.media
				.getAssets()
				.some((asset) => asset.id === job.mediaId && asset.type === "audio")
		)
			throw new Error(
				"The saved audio asset is missing. Nothing was regenerated.",
			);
		await saveVoice({ ...job, status: "PLACING" });
		try {
			assertPlan(plan);
			signal?.throwIfAborted();
			await dispatch(
				"place_scene_voiceover",
				{
					version: scope.version,
					sceneId: scope.sceneId,
					mediaId: job.mediaId,
					narrationText: job.text,
					engine: job.engine,
					voice: job.voice,
					provider: job.provider,
					performance: job.performance ?? null,
					...(job.words ? { words: job.words } : {}),
				},
				target,
			);
			await saveVoice({ ...job, status: "PLACED" });
		} catch (cause) {
			if (!context().scene.voiceover)
				await saveVoice({ ...job, status: "READY" });
			throw cause;
		}
	};
	const execute = async (
		plan: OutputPlan,
		signal: AbortSignal,
		progress: (message: string) => void | Promise<void>,
	) => {
		assertPlan(plan);
		if (plan.mode === "skip") return;
		const before = getEditorTools(editor).target();
		const unchanged = () => {
			if (
				JSON.stringify(before) !==
				JSON.stringify(getEditorTools(editor).target())
			)
				throw new Error(
					"The editor changed during generation. The saved result is retained; review before placement.",
				);
		};
		if (plan.kind === "voice") {
			await progress(
				plan.mode === "reuse" ? "Reusing saved speech" : "Generating speech…",
			);
			await generateVoice(plan, signal);
			signal.throwIfAborted();
			unchanged();
			await progress("Placing measured speech…");
			await placeVoice(plan, signal);
		} else {
			if (plan.mode === "generate") {
				plan = reviewedImageQuote(plan, await prepareImage(plan.retry));
			}
			await progress(
				plan.mode === "reuse"
					? "Checking existing image job"
					: "Submitting quoted image…",
			);
			let job = await startImage(plan, signal);
			while (!job.imageUrl && !job.mediaId) {
				if (["FAILED", "CANCELLED", "UNCONFIRMED"].includes(job.status))
					throw new Error(`Image ${job.status}; inspect provider history.`);
				await progress(`Image ${job.status.toLowerCase()}…`);
				const checked = await checkImage(signal);
				job = checked.job;
				if (!job.imageUrl)
					await new Promise<void>((resolve, reject) => {
						const done = () => {
							signal.removeEventListener("abort", abort);
							resolve();
						};
						const timer = setTimeout(done, checked.pollAfterSeconds * 1000);
						const abort = () => {
							clearTimeout(timer);
							reject(signal.reason ?? new Error("Stopped"));
						};
						signal.addEventListener("abort", abort, { once: true });
						if (signal.aborted) abort();
					});
			}
			signal.throwIfAborted();
			unchanged();
			await progress("Importing and placing image…");
			await placeImage(plan, signal);
		}
	};
	return {
		keys,
		image,
		voice,
		prepareImage,
		startImage,
		checkImage,
		placeImage,
		prepareVoice,
		generateVoice,
		placeVoice,
		execute,
	};
}
