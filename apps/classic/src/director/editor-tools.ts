import {
	createVoiceoverFitAdapter,
	type VoiceoverFitPlan,
} from "./voiceover-fit";
import {
	readGenerationJob,
	voiceJobSchema,
	voiceJobKey,
} from "./generation-state";
import { UpdateElementsCommand, MoveElementCommand } from "@/commands";
import {
	readSeries,
	selectSeries,
	saveScenePrompt,
	imagePlacement,
	linkedImage,
} from "./illustration-plan";
import {
	guidelineSnapshot,
	listGuidelines,
	newerRevision,
	readGuideline,
	readLatestReady,
} from "@/brand-guidelines/client";
import { projectReferences } from "@/brand-guidelines/schema";
import {
	saveSpeechPerformance,
	linkedVoiceover,
	sceneSpeech,
	voiceoverOverflow,
} from "./voiceover-plan";
import {
	editorToolSchemas,
	placeSceneVoiceoverInputSchema,
} from "./editor-tool-contract";
import { DeleteElementsCommand } from "@/commands/timeline/element/delete-elements";
import { buildElementFromMedia } from "@/timeline/element-utils";
import type { Production } from "@/production/contract";
import { draftForAgent } from "./draft-adapter";
import { activeDraft, placedDraft } from "@/production/project-draft";
import {
	saveShotList,
	shotDurations,
	shotPaceReport,
} from "@/production/shots";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import { createDraftAdapter } from "./draft-adapter";
import type { Placeholder } from "./editor-tool-contract";
import { UpdateProjectSettingsCommand } from "@/commands/project/update-project-settings";
import { createProjectMediaAdapter } from "./project-media";
import { createStickerAdapter } from "./sticker-adapter";
import { createLibraryAudioAdapter } from "./library-audio";
import {
	downloadLibraryAudio,
	libraryAudioSource,
} from "./library-audio-download";
import { searchLibraryItems } from "@/openfilm-library/search";
import { searchStickers } from "@/stickers";
import { buildElementFromSticker } from "@/stickers/build-element";
import { useStickersStore } from "@/stickers/stickers-store";
import type { TimelineElement } from "@/timeline/types";
import type { EditorCore } from "@/core";
import { BatchCommand, InsertElementCommand } from "@/commands";
import { buildGraphicElement } from "@/timeline/element-utils";
import {
	mediaTimeFromSeconds,
	mediaTimeToSeconds,
	roundMediaTime,
	TICKS_PER_SECOND,
} from "@/wasm";
import { readDirectorProject, sceneTracks } from "./project-context";
import type { EditorTarget } from "./editor-tool-contract";

import { createEditorDispatcher } from "./editor-dispatcher";
import { addExtensionMedia } from "@/media/add-extension-media";
import { editKinds, type PlanStyle } from "@/editing/contract";
import { DIRECTOR_MODEL_STORAGE_KEY } from "./models";
import { SAFE_ZONE } from "@/editing/defaults";
import {
	availableEditStyles,
	editDefaults,
	resolveEditStyle,
} from "@/editing/edit-style";
import { editPlanToSave } from "@/editing/plan-merge";
import { withEditPlan } from "@/editing/plan-state";

const sessions = new WeakMap<
	EditorCore,
	ReturnType<typeof createClassicEditorTools>
>();
export function getEditorTools(editor: EditorCore) {
	let tools = sessions.get(editor);
	if (!tools) {
		tools = createClassicEditorTools(editor);
		sessions.set(editor, tools);
	}
	return tools;
}

function createClassicEditorTools(editor: EditorCore) {
	const sessionId = crypto.randomUUID();
	let revision = 0,
		previous = "";
	let lastBatch: BatchCommand | undefined;
	let lastBatchTarget: EditorTarget | undefined;
	const target = (): EditorTarget => {
		const project = editor.project.getActiveOrNull();
		const scene = editor.scenes.getActiveSceneOrNull();
		const snapshot = JSON.stringify([
			project?.metadata.id,
			project?.settings,
			project?.production,
			scene?.id,
			scene?.tracks,
		]);
		if (snapshot !== previous) {
			previous = snapshot;
			revision++;
		}
		return {
			projectId: project?.metadata.id ?? "none",
			sceneId: scene?.id ?? "none",
			revision: `${sessionId}:${revision}`,
		};
	};
	const stickerExtension = createStickerAdapter({
		target,
		// The Director only places flags and shapes as stickers. Other Elements
		// sources (icons, memes, GIFs…) import media or call outside services.
		search: async (query, category) => {
			const results = await Promise.all(
				(category === "all" ? (["flags", "shapes"] as const) : [category]).map(
					(source) => searchStickers({ query, category: source, limit: 24 }),
				),
			);
			const items = results.flatMap((result) => result.items).slice(0, 24);
			return {
				items,
				total: results.reduce((sum, result) => sum + result.total, 0),
				hasMore: results.some((result) => result.hasMore),
			};
		},
		build: async (item, input) => {
			const startTime =
				input.startSeconds === null
					? editor.playback.getCurrentTime()
					: mediaTimeFromSeconds({ seconds: input.startSeconds });
			const built = await buildElementFromSticker(item, startTime);
			return {
				...built,
				...(input.seconds !== null
					? { duration: mediaTimeFromSeconds({ seconds: input.seconds }) }
					: {}),
			};
		},
		insert: (element, item) => {
			const insert = new InsertElementCommand({
				element,
				placement: { mode: "auto", preserveStartTime: true },
			});
			const batch = new BatchCommand([insert]);
			try {
				editor.command.execute({ command: batch });
				const placed = sceneTracks(editor.scenes.getActiveScene())
					.flatMap<TimelineElement>((track) => track.elements)
					.find((clip) => clip.id === insert.getElementId());
				if (!placed)
					throw new Error(
						"The sticker was not placed; insertion was rolled back.",
					);
				lastBatch = batch;
				lastBatchTarget = target();
				useStickersStore.getState().addToRecentStickers({ stickerId: item.id });
				return {
					elementId: placed.id,
					stickerId: item.id,
					name: placed.name,
					type: placed.type,
					start: mediaTimeToSeconds({ time: placed.startTime }),
					seconds: mediaTimeToSeconds({ time: placed.duration }),
					undoable: true,
				};
			} catch (cause) {
				if (editor.command.isLatest(batch)) editor.command.undo();
				else batch.undo();
				throw cause;
			}
		},
	});
	const projectMedia = createProjectMediaAdapter({
		target,
		assets: () => editor.media.getAssets(),
		insert: (asset, input, seconds) => {
			const startTime = mediaTimeFromSeconds({ seconds: input.startSeconds });
			const duration = mediaTimeFromSeconds({ seconds });
			const insert = new InsertElementCommand({
				element: buildElementFromMedia({
					mediaId: asset.id,
					mediaType: asset.type,
					name: asset.name,
					startTime,
					duration,
				}),
				placement: { mode: "auto", preserveStartTime: true },
			});
			// Native first-visual insertion can configure canvas/fps; include those settings in undo.
			const firstVisual =
				asset.type !== "audio" &&
				sceneTracks(editor.scenes.getActiveScene()).every(
					(track) => track.elements.length === 0,
				);
			const batch = new BatchCommand(
				firstVisual ? [new UpdateProjectSettingsCommand({}), insert] : [insert],
			);
			try {
				editor.command.execute({ command: batch });
				const placed = sceneTracks(editor.scenes.getActiveScene())
					.flatMap<TimelineElement>((track) => track.elements)
					.find((clip) => clip.id === insert.getElementId());
				if (
					!placed ||
					!("mediaId" in placed) ||
					placed.mediaId !== asset.id ||
					placed.startTime !== startTime ||
					placed.duration !== duration
				)
					throw new Error(
						"Media placement did not match the request; insertion was rolled back.",
					);
				lastBatch = batch;
				lastBatchTarget = target();
				return {
					elementId: placed.id,
					mediaId: asset.id,
					type: placed.type,
					start: mediaTimeToSeconds({ time: placed.startTime }),
					seconds: mediaTimeToSeconds({ time: placed.duration }),
					undoable: true,
				};
			} catch (cause) {
				if (editor.command.isLatest(batch)) editor.command.undo();
				else batch.undo();
				throw cause;
			}
		},
	});
	const libraryAudio = createLibraryAudioAdapter({
		target,
		add: async (item, provider, startSeconds, expected, signal) => {
			if (JSON.stringify(target()) !== JSON.stringify(expected))
				throw new Error(
					"The project or timeline changed. Add the audio again.",
				);
			const file = await downloadLibraryAudio(item, signal);
			const source = libraryAudioSource(item, provider);
			const imported = await addExtensionMedia(editor, [file], source, {
				startTime: mediaTimeFromSeconds({ seconds: startSeconds }),
				expectedProjectId: expected.projectId,
				expectedSceneId: expected.sceneId,
				signal,
				beforeExecute: () => {
					if (JSON.stringify(target()) !== JSON.stringify(expected))
						throw new Error(
							"The project or timeline changed. Add the audio again.",
						);
				},
			});
			signal?.throwIfAborted();
			const placed = sceneTracks(editor.scenes.getActiveScene())
				.flatMap<TimelineElement>((track) => track.elements)
				.find(
					(clip) =>
						clip.type === "audio" &&
						"mediaId" in clip &&
						clip.mediaId === imported.mediaIds[0],
				);
			if (!placed) {
				if (editor.command.isLatest(imported.command)) editor.command.undo();
				throw new Error(
					"Audio placement did not match the request; insertion was rolled back.",
				);
			}
			lastBatch = imported.command;
			lastBatchTarget = target();
			return {
				elementId: placed.id,
				mediaId: imported.mediaIds[0],
				source,
				start: startSeconds,
				seconds: mediaTimeToSeconds({ time: placed.duration }),
				undoable: true,
			};
		},
	});

	const create = (scenes: Placeholder[], production?: Production) => {
		const scene = editor.scenes.getActiveSceneOrNull();
		if (!scene) throw new Error("No active scene.");
		const elements = sceneTracks(scene).flatMap<TimelineElement>(
			(track) => track.elements,
		);
		const links = new Set(
			elements.map((clip) => clip.storySceneId).filter(Boolean),
		);
		const linked = scenes.map((item) => ({
			...item,
			storySceneId: item.storySceneId ?? crypto.randomUUID(),
		}));
		for (const item of linked) {
			if (links.has(item.storySceneId))
				throw new Error("A placeholder for that story scene already exists.");
			links.add(item.storySceneId);
		}
		let end = elements.reduce(
			(n, clip) =>
				Math.max(
					n,
					mediaTimeToSeconds({ time: clip.startTime }) +
						mediaTimeToSeconds({ time: clip.duration }),
				),
			0,
		);
		const commands = linked.map((item) => {
			const element = {
				...buildGraphicElement({
					definitionId: "rectangle",
					name: item.name,
					startTime: mediaTimeFromSeconds({ seconds: end }),
				}),
				duration: mediaTimeFromSeconds({ seconds: item.seconds }),
				opacity: 0,
				storySceneId: item.storySceneId,
			};
			end += item.seconds;
			return new InsertElementCommand({
				element,
				placement: {
					mode: "auto",
					trackType: "graphic",
					preserveStartTime: true,
				},
			});
		});
		const draft = activeDraft(production);
		const batch = new BatchCommand([
			...commands,
			...(production && draft
				? [
						new UpdateProductionCommand(
							placedDraft(
								production,
								draft.version,
								commands.map((command, index) => ({
									storySceneId: linked[index].storySceneId,
									elementId: command.getElementId(),
								})),
							),
						),
					]
				: []),
		]);
		try {
			editor.command.execute({ command: batch });
			const placed = sceneTracks(
				editor.scenes.getActiveScene(),
			).flatMap<TimelineElement>((track) => track.elements);
			const created = commands.map((command) => {
				const clip = placed.find((clip) => clip.id === command.getElementId());
				if (!clip)
					throw new Error(
						"Placeholder placement failed; the batch was rolled back.",
					);
				return {
					elementId: clip.id,
					storySceneId: clip.storySceneId,
					name: clip.name,
					start: mediaTimeToSeconds({ time: clip.startTime }),
					seconds: mediaTimeToSeconds({ time: clip.duration }),
				};
			});
			lastBatch = batch;
			lastBatchTarget = target();
			return {
				created,
				placeholder: "Transparent graphic clips; no generated media.",
				undoable: true,
			};
		} catch (cause) {
			if (editor.command.isLatest(batch)) editor.command.undo();
			else batch.undo();
			throw cause;
		}
	};
	const saveProduction = (production: Production) => {
		const batch = new BatchCommand([new UpdateProductionCommand(production)]);
		editor.command.execute({ command: batch });
		lastBatch = batch;
		lastBatchTarget = target();
	};
	const illustration = (name: string, args: unknown) => {
		const production = editor.project.getActiveOrNull()?.production;
		if (name === "read_series") {
			const series = production?.series;
			if (!series)
				return listGuidelines().then((available) => ({
					...readSeries(production),
					available,
				}));
			const pinned = series.guidelineSnapshot?.revision ?? series.revision;
			return newerRevision(series.id, pinned).then((latest) => ({
				...readSeries(production),
				...(latest && {
					newerRevision: {
						pinned,
						latest,
						note: `This project uses revision ${pinned}; revision ${latest} is newer. Tell the creator and offer to update with use_series; update only after their yes in the current conversation.`,
					},
				}),
			}));
		}
		if (name === "use_series")
			return (async () => {
				const id = editorToolSchemas.use_series.parse(args).id;
				const guideline = await readLatestReady(id);
				const next = selectSeries(
					editor.project.getActiveOrNull()?.production,
					id,
					guidelineSnapshot(guideline),
					projectReferences(guideline),
				);
				saveProduction(next);
				return readSeries(next);
			})();
		if (name === "use_style")
			return (async () => {
				const { source, slug } = editorToolSchemas.use_style.parse(args);
				const current = editor.project.getActiveOrNull()?.production ?? {
					drafts: [],
					activeVersion: 1,
					jobs: [],
				};
				if (!source || !slug) {
					const { videoStyle: _, ...rest } = current;
					saveProduction(rest);
					return { videoStyle: null };
				}
				const { catalogueSchema, toVideoStyle, visibleEntries } = await import(
					"@/style-library/catalogue"
				);
				const data = (await import("@/style-library/catalogue.json")).default;
				const entry = visibleEntries(catalogueSchema.parse(data)).find(
					(item) => item.source === source && item.slug === slug,
				);
				if (!entry) throw new Error("No such library style; use find_styles.");
				const videoStyle = toVideoStyle(entry);
				saveProduction({ ...current, videoStyle });
				return {
					videoStyle: {
						name: videoStyle.name,
						card: `/style-library/${source}/${slug}`,
					},
					guidelineUnchanged: true,
				};
			})();
		if (name === "read_guideline")
			return (async () => {
				const { section } = editorToolSchemas.read_guideline.parse(args);
				const series = production?.series;
				if (!series)
					throw new Error(
						"No channel guideline is selected. Use read_series to list them.",
					);
				const pinned = series.guidelineSnapshot?.revision ?? series.revision;
				const guideline = await readGuideline(series.id, pinned || undefined);
				return {
					id: guideline.id,
					revision: guideline.revision,
					section,
					content: guideline[section] ?? null,
				};
			})();
		if (name === "save_scene_speech") {
			const input = editorToolSchemas.save_scene_speech.parse(args);
			const next = saveSpeechPerformance(
				production,
				input.version,
				input.sceneId,
				input.performance,
			);
			saveProduction(next);
			return {
				draft: draftForAgent(activeDraft(next)),
				saved: true,
				generationStarted: false,
			};
		}
		if (name === "save_shot_list") {
			const input = editorToolSchemas.save_shot_list.parse(args);
			const next = saveShotList(
				production as Production,
				input.version,
				input.sceneId,
				input.shots,
			);
			saveProduction(next);
			const scene = activeDraft(next)?.scenes.find(
				(item) => item.id === input.sceneId,
			);
			const shots = scene?.shots ?? [];
			const seconds = shotDurations(shots, {
				estimatedSeconds:
					scene?.measuredSeconds ?? scene?.estimatedSeconds ?? 1,
				wordCount: (shots.at(-1)?.lastWord ?? 0) + 1,
				words: scene?.voiceover?.words,
			});
			return {
				saved: true,
				sceneId: input.sceneId,
				shots: shots.map((shot, index) => ({
					id: shot.id,
					kind: shot.kind,
					seconds: seconds[index],
				})),
				paceProblems: shotPaceReport(
					seconds,
					next.series?.guidelineSnapshot?.pacing,
				),
				approved: false,
				generationStarted: false,
				next: "Ask the creator to review and approve the shot list in Production draft.",
			};
		}
		if (name === "save_scene_prompt") {
			const next = saveScenePrompt(production, args);
			saveProduction(next);
			return {
				draft: draftForAgent(activeDraft(next)),
				saved: true,
				generationStarted: false,
			};
		}
		const plan = imagePlacement(production, args);
		const asset = editor.media
			.getAssets()
			.find(
				(asset) => asset.id === plan.input.mediaId && asset.type === "image",
			);
		if (!asset) throw new Error("Import an image asset before placement.");
		const track = sceneTracks(editor.scenes.getActiveScene()).find((track) =>
			track.elements.some((clip) => clip.id === plan.scene.elementId),
		);
		const placeholder = track?.elements.find(
			(clip) => clip.id === plan.scene.elementId,
		);
		if (
			!track ||
			!placeholder ||
			placeholder.type !== "graphic" ||
			placeholder.opacity !== 0 ||
			placeholder.storySceneId !== plan.scene.id
		)
			throw new Error(
				"The blank placeholder changed; existing edits were preserved.",
			);
		const insert = new InsertElementCommand({
			element: {
				...buildElementFromMedia({
					mediaId: asset.id,
					mediaType: "image",
					name: plan.scene.name ?? asset.name,
					duration: placeholder.duration,
					startTime: placeholder.startTime,
				}),
				storySceneId: plan.scene.id,
			},
			placement: { mode: "auto", trackType: "video", preserveStartTime: true },
		});
		const batch = new BatchCommand([
			new DeleteElementsCommand({
				elements: [{ trackId: track.id, elementId: placeholder.id }],
			}),
			insert,
			new UpdateProductionCommand(
				linkedImage(
					plan.production,
					plan.scene.id,
					asset.id,
					insert.getElementId(),
				),
			),
		]);
		try {
			editor.command.execute({ command: batch });
			if (
				!sceneTracks(editor.scenes.getActiveScene()).some((track) =>
					track.elements.some((clip) => clip.id === insert.getElementId()),
				)
			)
				throw new Error("Image placement failed.");
			lastBatch = batch;
			lastBatchTarget = target();
			return {
				elementId: insert.getElementId(),
				mediaId: asset.id,
				storySceneId: plan.scene.id,
				undoable: true,
			};
		} catch (cause) {
			if (editor.command.isLatest(batch)) editor.command.undo();
			else batch.undo();
			throw cause;
		}
	};

	const voiceoverSource = (args: unknown) => {
		const input = placeSceneVoiceoverInputSchema.parse(args);
		const plan = sceneSpeech(
			editor.project.getActiveOrNull()?.production,
			input.version,
			input.sceneId,
		);
		if (plan.scene.voiceover)
			throw new Error(
				"This scene already has a voiceover; existing audio was preserved.",
			);
		if (input.narrationText !== plan.text)
			throw new Error("The saved narration changed.");
		const asset = editor.media
			.getAssets()
			.find((item) => item.id === input.mediaId && item.type === "audio");
		if (!asset?.duration)
			throw new Error("Import a measured audio asset first.");
		const clip = sceneTracks(editor.scenes.getActiveScene())
			.flatMap((track) => track.elements as readonly TimelineElement[])
			.find(
				(clip) =>
					clip.id === plan.scene.elementId &&
					clip.storySceneId === plan.scene.id &&
					clip.type !== "audio",
			);
		if (!clip) throw new Error("The linked scene clip is missing or changed.");
		voiceoverOverflow(asset.duration, 600);
		return { input, plan, asset, clip, seconds: asset.duration };
	};
	const voiceover = (args: unknown, fit?: VoiceoverFitPlan) => {
		const { input, plan, asset, clip, seconds } = voiceoverSource(args);
		voiceoverOverflow(
			seconds,
			mediaTimeToSeconds({
				time: fit ? roundMediaTime({ time: fit.duration }) : clip.duration,
			}),
		);
		const insert = new InsertElementCommand({
			element: {
				...buildElementFromMedia({
					mediaId: asset.id,
					mediaType: "audio",
					name: `${plan.scene.name ?? "Scene"} · Voiceover`,
					duration: mediaTimeFromSeconds({ seconds: seconds }),
					startTime: clip.startTime,
				}),
				storySceneId: plan.scene.id,
			},
			placement: { mode: "auto", trackType: "audio", preserveStartTime: true },
		});
		let next = linkedVoiceover(plan.production, input.version, input.sceneId, {
			assetId: asset.id,
			elementId: insert.getElementId(),
			seconds: seconds,
			text: plan.text,
			segmentIds: plan.scene.narrationSegmentIds,
			provider: input.provider,
			...(input.performance ? { performance: input.performance } : {}),
			engine: input.engine,
			voice: input.voice,
			...(input.words ? { words: input.words } : {}),
		});
		if (fit)
			next = {
				...next,
				drafts: next.drafts.map((draft) =>
					draft.version === input.version
						? {
								...draft,
								scenes: draft.scenes.map((scene) =>
									scene.id === input.sceneId
										? {
												...scene,
												measuredSeconds: seconds,
												timingSource: "measured" as const,
											}
										: scene,
								),
							}
						: draft,
				),
			};
		const before = sceneTracks(editor.scenes.getActiveScene()).flatMap(
			(track) =>
				track.elements.map((element) => ({ trackId: track.id, element })),
		);
		const batch = new BatchCommand([
			...(fit
				? [
						new MoveElementCommand({
							moves: fit.moves.map((move) => ({
								elementId: move.id,
								sourceTrackId: move.trackId,
								targetTrackId: move.trackId,
								newStartTime: roundMediaTime({ time: move.newStartTime }),
							})),
						}),
						new UpdateElementsCommand({
							updates: [
								{
									trackId:
										before.find((item) => item.element.id === clip.id)
											?.trackId ?? "",
									elementId: clip.id,
									patch: { duration: roundMediaTime({ time: fit.duration }) },
								},
							],
						}),
					]
				: []),
			insert,
			new UpdateProductionCommand(next),
		]);
		try {
			editor.command.execute({ command: batch });
			if (
				!sceneTracks(editor.scenes.getActiveScene()).some((track) =>
					track.elements.some((item) => item.id === insert.getElementId()),
				)
			)
				throw new Error("Voiceover placement failed.");
			if (fit) {
				const after = sceneTracks(editor.scenes.getActiveScene()).flatMap(
					(track) =>
						track.elements.map((element) => ({ trackId: track.id, element })),
				);
				if (
					after.length !== before.length + 1 ||
					before.some(({ trackId, element }) => {
						const actual = after.find((item) => item.element.id === element.id);
						const move = fit.moves.find((item) => item.id === element.id);
						return (
							!actual ||
							actual.trackId !== trackId ||
							actual.element.startTime !==
								(move?.newStartTime ?? element.startTime) ||
							actual.element.duration !==
								(element.id === fit.visualId ? fit.duration : element.duration)
						);
					})
				)
					throw new Error(
						"Timing changes did not match the review; the edit was rolled back.",
					);
				const audio = after.find(
					(item) => item.element.id === insert.getElementId(),
				)?.element;
				if (
					!audio ||
					audio.startTime !== clip.startTime ||
					audio.duration !== mediaTimeFromSeconds({ seconds: seconds })
				)
					throw new Error(
						"Audio placement did not match the review; the edit was rolled back.",
					);
			}
			lastBatch = batch;
			lastBatchTarget = target();
			return {
				elementId: insert.getElementId(),
				mediaId: asset.id,
				seconds: seconds,
				storySceneId: plan.scene.id,
				undoable: true,
			};
		} catch (cause) {
			if (editor.command.isLatest(batch)) editor.command.undo();
			else batch.undo();
			throw cause;
		}
	};

	const fitAdapter = createVoiceoverFitAdapter({
		target,
		source: async (input) => {
			const initial = target();
			const scope = {
				projectId: initial.projectId,
				classicSceneId: initial.sceneId,
				...input,
			};
			const job = await readGenerationJob(voiceJobKey(scope), voiceJobSchema);
			if (!job?.mediaId || !["READY", "PLACED"].includes(job.status))
				throw new Error(
					"Use a completed saved voiceover first. Pending or unconfirmed work cannot be fitted.",
				);
			const placement = {
				...input,
				mediaId: job.mediaId,
				narrationText: job.text,
				provider: job.provider,
				performance: job.performance ?? null,
				engine: job.engine,
				voice: job.voice,
			};
			const { plan, clip, seconds } = voiceoverSource(placement);
			if (plan.scene.media !== "still")
				throw new Error(
					"This first fit adapter supports still-image scenes only.",
				);
			if (
				job.provider === "gemini" &&
				JSON.stringify(job.performance) !==
					JSON.stringify(plan.scene.speechPerformance)
			)
				throw new Error("The saved speech performance changed.");
			const audioDuration = Math.ceil(seconds * TICKS_PER_SECOND);
			return {
				placement,
				visualId: clip.id,
				audioSeconds: seconds,
				audioDuration,
				ticksPerSecond: TICKS_PER_SECOND,
				jobIdentity: JSON.stringify(job),
				clips: sceneTracks(editor.scenes.getActiveScene()).flatMap((track) =>
					track.elements.map((element) => ({
						id: element.id,
						trackId: track.id,
						name: element.name,
						type: element.type,
						startTime: element.startTime,
						duration: element.duration,
						storySceneId: element.storySceneId,
						blank:
							element.type === "graphic" &&
							element.definitionId === "rectangle" &&
							element.opacity === 0,
						animated: Boolean(
							element.animations &&
								(Object.keys(element.animations.channels).length ||
									Object.keys(element.animations.bindings).length),
						),
					})),
				),
			};
		},
		apply: (source, plan) => voiceover(source.placement, plan),
	});

	// Plan 32 · L2: one link into the media library (or its subtitles as text).
	const linkImport = async (args: unknown, signal?: AbortSignal) => {
		const input = editorToolSchemas.import_from_link.parse(args);
		const { fetchLink, linkSource, subtitleText, LINK_PROVIDER } = await import(
			"@/link-import/import-link"
		);
		const { key, info, file } = await fetchLink(input, signal);
		const about = { title: info.title, channel: info.channel, url: info.url };
		if (input.fetch === "subtitles")
			return { ...about, subtitles: subtitleText(await file.text()) };
		const existing = editor.media
			.getAssets()
			.find(
				(asset) =>
					asset.source?.provider === LINK_PROVIDER &&
					asset.source.assetId === key,
			);
		const described = (asset: {
			id: string;
			type: string;
			duration?: number;
		}) => ({
			...about,
			mediaId: asset.id,
			type: asset.type,
			seconds: asset.duration ?? info.duration,
		});
		if (existing) return { ...described(existing), reused: true };
		const projectId = editor.project.getActive()?.metadata.id;
		if (!projectId) throw new Error("Open a project before importing.");
		const { processMediaAssets } = await import("@/media/processing");
		const { AddMediaAssetCommand } = await import("@/commands/media");
		const [asset] = await processMediaAssets({ files: [file] });
		signal?.throwIfAborted();
		if (!asset) throw new Error("The editor could not read the downloaded file.");
		const add = new AddMediaAssetCommand(projectId, {
			...asset,
			name: info.title,
			source: linkSource(info, key),
		});
		const batch = new BatchCommand([add]);
		editor.command.execute({ command: batch });
		lastBatch = batch;
		lastBatchTarget = target();
		return {
			...described({ ...asset, id: add.getAssetId() }),
			reused: false,
			next: "In the media library, not on the timeline. Place it with add_project_media in a later turn if the creator wants it on the timeline.",
		};
	};

	// Styles learned from a reference in this session (plan 29 · E7); a saved plan keeps its style whole.
	const learnedStyles = new Map<string, PlanStyle>();
	const editStyles = (production: Production | undefined) => [
		...availableEditStyles(production),
		...learnedStyles.values(),
	];
	const learnStyle = async (args: unknown, signal?: AbortSignal) => {
		const { url } = editorToolSchemas.learn_edit_style.parse(args);
		const response = await fetch("/api/editing/learn-style", {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({
				url,
				model: localStorage.getItem(DIRECTOR_MODEL_STORAGE_KEY) ?? undefined,
			}),
			signal,
		});
		const result = await response.json().catch(() => null);
		if (!response.ok)
			throw new Error(result?.error ?? "The style could not be learned.");
		const id = `learned:${learnedStyles.size + 1}`;
		const style: PlanStyle = {
			id,
			name: `Learned from ${String(result.source?.title ?? "a reference").slice(0, 150)}`,
			values: result.editing,
		};
		learnedStyles.set(id, style);
		return {
			styleId: id,
			name: style.name,
			editing: result.editing,
			pacing: result.pacing,
			marks: result.marks,
			numbers: result.numbers,
			look: result.judgement?.look,
			notes: result.judgement?.notes,
			...(result.judgeError && { judgeError: result.judgeError }),
			next: "Save the plan with this styleId to edit in this style. Tell the creator which values were measured, judged from frames or guessed, and that Brand Guidelines → Styles → Learn from a video keeps it for the channel.",
		};
	};

	const editPlan = async (
		name: string,
		args: unknown,
		signal?: AbortSignal,
	) => {
		if (name === "learn_edit_style") return learnStyle(args, signal);
		const production = editor.project.getActive().production;
		if (name === "read_edit_style") {
			const draft = activeDraft(production);
			const { style, chosen } = resolveEditStyle(production, draft);
			return {
				style: { id: style.id, name: style.name, ...style.values },
				chosen,
				...(!chosen && {
					note: "Nobody chose an edit style and the channel has none. Unless the creator's message names one or gives a reference video link (use learn_edit_style), ask which style they want or suggest one from available with a reason before saving a plan.",
				}),
				available: editStyles(production).map((item) => ({
					id: item.id,
					name: item.name,
					...item.values,
				})),
				defaults: editDefaults(style.values),
				safeZone: SAFE_ZONE,
				kinds: editKinds,
				channelPacing: production?.series?.guidelineSnapshot?.pacing ?? null,
			};
		}
		const input = editorToolSchemas.save_edit_plan.parse(args);
		const draft = activeDraft(production);
		const next = editPlanToSave(
			draft,
			input,
			libraryAudio.findDiscovered,
			editStyles(production),
		);
		if (!production || !draft || !("plan" in next)) return next;
		// Loaded here so the Director's other tools don't pull in the apply path.
		const { previewEditPlan } = await import("@/editing/apply");
		saveProduction(withEditPlan(production, draft.version, next.plan));
		const result = {
			saved: true,
			version: draft.version,
			edits: next.plan.edits.length,
			style: resolveEditStyle(production, { ...draft, editPlan: next.plan })
				.style.name,
		};
		try {
			const saved = activeDraft(editor.project.getActive().production);
			if (!saved) throw new Error("The saved draft is missing.");
			const { statuses, warnings } = previewEditPlan(editor, saved);
			return { ...result, report: { statuses, warnings } };
		} catch (cause) {
			return {
				...result,
				reportError:
					cause instanceof Error ? cause.message : "The preview failed.",
			};
		}
	};

	const library = async (
		name: string,
		args: unknown,
		expected: EditorTarget,
		signal?: AbortSignal,
	) => {
		if (name === "search_library")
			return searchLibraryItems(editorToolSchemas.search_library.parse(args));
		// Loaded here so the Director's other tools don't pull in the drawing code.
		const { addLibraryItem } = await import("@/openfilm-library/add-item");
		const { command, ...added } = await addLibraryItem(
			editor,
			editorToolSchemas.add_library_item.parse(args),
			() => {
				signal?.throwIfAborted();
				if (JSON.stringify(target()) !== JSON.stringify(expected))
					throw new Error(
						"The project or timeline changed. Nothing was added; try again.",
					);
			},
			signal,
		);
		lastBatch = command;
		lastBatchTarget = target();
		return { ...added, undoable: true };
	};

	const draftExtension = createDraftAdapter({
		read: () => editor.project.getActiveOrNull()?.production,
		save: (production) => {
			const batch = new BatchCommand([new UpdateProductionCommand(production)]);
			editor.command.execute({ command: batch });
			lastBatch = batch;
			lastBatchTarget = target();
		},
		place: create,
	});
	const dispatch = createEditorDispatcher({
		target,
		extension: (name, args, scope, signal) =>
			name === "import_from_link"
				? linkImport(args, signal)
				: name === "read_transcript" || name === "make_clip_video"
					? import("@/clips/clip-tools").then(({ runClipTool }) =>
							runClipTool(editor, name, args),
						)
					: name === "search_project_media" || name === "add_project_media"
						? projectMedia(name, args, scope, signal)
						: ["search_sfx", "search_music", "add_library_audio"].includes(name)
							? libraryAudio(name, args, scope, signal)
							: name === "search_library" || name === "add_library_item"
								? library(name, args, scope, signal)
								: name === "review_scene_voiceover_fit"
									? (async () => {
											const {
												id: _approval,
												target: _scope,
												...review
											} = await fitAdapter.review(
												editorToolSchemas.review_scene_voiceover_fit.parse(
													args,
												),
												signal,
											);
											return {
												...review,
												shifts: review.shifts.slice(0, 60),
												shiftedClipCount: review.shifts.length,
												shiftsTruncated: review.shifts.length > 60,
												applied: false,
												next: "Use Review fit to narration in Production; Apply requires the creator's explicit control.",
											};
										})()
									: name === "apply_scene_voiceover_fit"
										? fitAdapter.apply(
												editorToolSchemas.apply_scene_voiceover_fit.parse(args)
													.reviewId,
												signal,
											)
										: name === "place_scene_voiceover"
											? voiceover(args)
											: [
														"read_series",
														"read_guideline",
														"use_series",
														"use_style",
														"save_scene_prompt",
														"save_shot_list",
														"save_scene_speech",
														"place_scene_image",
													].includes(name)
												? illustration(name, args)
												: [
															"read_edit_style",
															"save_edit_plan",
															"learn_edit_style",
														].includes(name)
													? editPlan(name, args, signal)
													: [
																"read_draft",
																"save_draft",
																"place_draft",
															].includes(name)
														? draftExtension(name, args)
														: stickerExtension(name, args, scope, signal),
		read: () => {
			const style = editor.project.getActiveOrNull()?.production?.videoStyle;
			return {
				source: "live-browser-editor",
				project: readDirectorProject(editor),
				// A setup edit (use_style) is not on the timeline; show it so it can be confirmed.
				...(style && { videoStyle: { name: style.name, slug: style.slug } }),
			};
		},
		create,

		undo: () => {
			const current = target();
			if (
				!lastBatch ||
				lastBatchTarget?.projectId !== current.projectId ||
				lastBatchTarget?.sceneId !== current.sceneId ||
				!editor.command.isLatest(lastBatch)
			)
				throw new Error(
					"The last Director edit is no longer the latest command. Use the editor's undo controls to review history.",
				);
			editor.command.undo();
			lastBatch = undefined;
			return { undone: true, project: readDirectorProject(editor) };
		},
	});
	return {
		target,
		dispatch,
		reviewVoiceoverFit: fitAdapter.review,
		beginTurn: libraryAudio.beginTurn,
	};
}
