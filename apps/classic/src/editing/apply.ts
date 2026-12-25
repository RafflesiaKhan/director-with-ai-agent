import {
	buildCutTransitionKeyframes,
	type CutTransitionId,
	withoutKeyframes,
} from "@/animation/presets";
import {
	getElementKeyframes,
	hasKeyframesForPath,
} from "@/animation/keyframe-query";
import { upsertElementKeyframe } from "@/animation/keyframes";
import type {
	AnimationInterpolation,
	AnimationPath,
	AnimationPropertyPath,
} from "@/animation/types";
import { resolveNumberAtTime } from "@/animation/values";
import {
	AddMediaAssetCommand,
	AddTrackCommand,
	BatchCommand,
	Command,
	type CommandResult,
	DeleteElementsCommand,
	InsertElementCommand,
	RemoveKeyframeCommand,
	RemoveTrackCommand,
	UpsertKeyframeCommand,
} from "@/commands";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import { EditorCore } from "@/core";
import {
	downloadLibraryAudio,
	libraryAudioSource,
} from "@/director/library-audio-download";
import { sceneTracks } from "@/director/project-context";
import { processMediaAssets } from "@/media/processing";
import type { MusicItem } from "@/music/types";
import type { ProductionDraft } from "@/production/contract";
import { getSfxSound, type SfxSound } from "@/sfx-kit/catalogue";
import { buildSubtitleTextElement } from "@/subtitles/build-subtitle-text-element";
import { KARAOKE_HIGHLIGHT } from "@/subtitles/insert";
import {
	buildElementFromMedia,
	isVisualElement,
} from "@/timeline/element-utils";
import {
	findTrackInSceneTracks,
	updateElementInSceneTracks,
} from "@/timeline/track-element-update";
import type { TimelineElement } from "@/timeline/types";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";
import { checkResolved } from "./checks";
import type { AppliedEdits } from "./contract";
import { editDefaults, resolveEditStyle } from "./edit-style";
import { liveDraft, removalOf, withEditPlan } from "./plan-state";
import {
	type ClipSpan,
	type EditContext,
	popInKeyframes,
	type ResolvedEdits,
	type ResolvedOverlay,
	resolveEditPlan,
} from "./resolve";

const POP_IN_SECONDS = 0.25;

/** What the overlay route renders for a card or callout (plan 29 · E6). */
const overlayRequest = (
	overlay: ResolvedOverlay,
	canvas: { width: number; height: number },
) => ({
	block: overlay.block,
	text: overlay.text,
	seconds: overlay.duration,
	width: Math.round(canvas.width),
	height: Math.round(canvas.height),
});
type OverlayRequest = ReturnType<typeof overlayRequest>;
/** One request per distinct card or callout in a pass. */
const overlayRequestKey = (request: OverlayRequest) =>
	[
		request.block,
		request.seconds,
		request.width,
		request.height,
		request.text,
	].join("|");
const OVERLAY_PROVIDER = "HyperFrames";

async function renderOverlayFile(
	request: OverlayRequest,
	signal?: AbortSignal,
) {
	const response = await fetch("/api/hyperframes/overlay", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(request),
		signal,
	});
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error ?? "The overlay did not render.");
	}
	return {
		// The render's cache key, which also follows the block's page; the asset keeps it.
		key: response.headers.get("X-Overlay-Key") ?? "",
		file: new File([await response.blob()], `${request.block}.webm`, {
			type: "video/webm",
		}),
	};
}

/** Keeps a music asset apart from sounds in the asset lookup. */
const musicKey = (item: MusicItem) => `music|${item.provider}|${item.id}`;

/**
 * A pass's commands as one timeline update and one notify on execute, undo and redo.
 * If a command throws, the ones that ran are undone, so nothing of the pass stays.
 */
class EditPassCommand extends Command {
	private batch: BatchCommand;

	constructor(private commands: Command[]) {
		super();
		this.batch = new BatchCommand(commands);
	}

	execute(): CommandResult | undefined {
		return EditorCore.getInstance().timeline.withHeldNotifications(() => {
			try {
				return this.batch.execute();
			} catch (error) {
				// A command that never ran has nothing to undo.
				for (const command of [...this.commands].reverse()) {
					try {
						command.undo();
					} catch {
						// Keep undoing the rest; the tracks are restored as a whole anyway.
					}
				}
				throw error;
			}
		});
	}

	undo(): void {
		EditorCore.getInstance().timeline.withHeldNotifications(() =>
			this.batch.undo(),
		);
	}

	redo(): CommandResult | undefined {
		return EditorCore.getInstance().timeline.withHeldNotifications(() =>
			this.batch.redo(),
		);
	}
}

/** The draft's scenes as they sit on the live timeline. */
export function buildEditContext(
	editor: EditorCore,
	draft: ProductionDraft,
	ignoreKeyframeIds: Set<string>,
): EditContext {
	const placed = sceneTracks(editor.scenes.getActiveScene()).flatMap((track) =>
		(track.elements as readonly TimelineElement[]).map((element) => ({
			trackId: track.id,
			element,
		})),
	);
	const find = (id: string | undefined) =>
		placed.find((item) => item.element.id === id);
	const seconds = (time: TimelineElement["startTime"]) =>
		mediaTimeToSeconds({ time });
	const span = (id: string | undefined): ClipSpan | undefined => {
		const item = find(id);
		if (!item) return undefined;
		const start = seconds(item.element.startTime);
		return {
			trackId: item.trackId,
			elementId: item.element.id,
			start,
			end: start + seconds(item.element.duration),
		};
	};
	const ignored = [...ignoreKeyframeIds].map((keyframeId) => ({ keyframeId }));

	return {
		scenes: draft.scenes.map((scene) => {
			const voice = find(scene.voiceover?.elementId)?.element;
			const words = voice ? scene.voiceover?.words : undefined;
			return {
				id: scene.id,
				name: scene.name ?? "Scene",
				clip: span(scene.elementId),
				audioStart:
					voice && words
						? seconds(voice.startTime) - seconds(voice.trimStart)
						: undefined,
				words,
				shots: (scene.shots ?? []).flatMap((shot) => {
					const clip = span(shot.elementId);
					return clip ? [{ ...clip, shotId: shot.id }] : [];
				}),
			};
		}),
		baseScale: (clip, localSeconds) => {
			const element = find(clip.elementId)?.element;
			if (!element || !isVisualElement(element)) return 1;
			return resolveNumberAtTime({
				baseValue: element.transform.scaleX,
				animations: withoutKeyframes(element.animations, ignored),
				propertyPath: "transform.scaleX",
				localTime: mediaTimeFromSeconds({ seconds: localSeconds }),
			});
		},
		canPush: (clip) => {
			const element = find(clip.elementId)?.element;
			return (
				element?.type === "image" &&
				!hasKeyframesForPath({
					animations: withoutKeyframes(element.animations, ignored),
					propertyPath: "transform.scaleX",
				})
			);
		},
		soundSeconds: (soundId) => getSfxSound(soundId)?.duration,
	};
}

function planOf(draft: ProductionDraft) {
	if (!draft.editPlan) throw new Error("There is no edit plan for this draft.");
	return draft.editPlan;
}

/** Resolves and checks the draft's edit plan against the timeline without changing it. */
export function previewEditPlan(
	editor: EditorCore,
	draft: ProductionDraft,
): ResolvedEdits {
	const plan = planOf(draft);
	const { style } = resolveEditStyle(
		editor.project.getActive().production,
		draft,
	);
	const defaults = editDefaults(style.values);
	const ignore = new Set(
		plan.applied?.keyframes.map((item) => item.keyframeId) ?? [],
	);
	const context = buildEditContext(editor, draft, ignore);
	return checkResolved({
		resolved: resolveEditPlan({ context, plan, defaults }),
		edits: plan.edits,
		context,
		defaults,
		style,
	});
}

/**
 * Puts the passing edits on the timeline as one undo step, first removing what the
 * previous pass created. Sounds download first; everything after runs without awaiting,
 * so the batch is built from the timeline as it is when it executes.
 */
export async function applyEditPlan(
	editor: EditorCore,
	draft: ProductionDraft,
	signal?: AbortSignal,
) {
	const projectId = editor.project.getActive().metadata.id;
	const sceneId = editor.scenes.getActiveScene().id;
	const sfxAsset = (soundId: string) =>
		editor.media
			.getAssets()
			.find(
				(asset) =>
					asset.source?.provider === "sfx-kit" &&
					asset.source.assetId === soundId,
			);

	const musicAsset = (item: MusicItem) =>
		editor.media
			.getAssets()
			.find(
				(asset) =>
					asset.source?.provider ===
						libraryAudioSource(item, item.provider)?.provider &&
					asset.source?.assetId === item.id,
			);

	// 6 (first, so a failed download changes nothing): each sound and the music the
	// project lacks.
	const toAdd: { item: SfxSound | MusicItem; file: File }[] = [];
	const music = planOf(draft).edits.find(
		(item) => item.enabled && item.kind === "music",
	)?.music;
	const soundIds = new Set(
		planOf(draft).edits.flatMap((item) =>
			item.enabled && item.kind === "sound" && item.sound ? [item.sound] : [],
		),
	);
	for (const soundId of soundIds) {
		const sound = getSfxSound(soundId);
		if (!sound || sfxAsset(soundId)) continue;
		try {
			toAdd.push({
				item: sound,
				file: await downloadLibraryAudio(sound, signal),
			});
		} catch (cause) {
			if (signal?.aborted) throw cause;
			throw new Error(
				`Could not download “${sound.name}”; nothing was changed.`,
			);
		}
	}
	if (music && !musicAsset(music)) {
		try {
			toAdd.push({
				item: music,
				file: await downloadLibraryAudio(music, signal),
			});
		} catch (cause) {
			if (signal?.aborted) throw cause;
			throw new Error(
				`Could not download “${music.title}”; nothing was changed.`,
			);
		}
	}
	const processed = toAdd.length
		? await processMediaAssets({ files: toAdd.map((item) => item.file) })
		: [];
	signal?.throwIfAborted();
	if (processed.length !== toAdd.length)
		throw new Error("The editor could not read the downloaded sounds.");

	// Cards and callouts render on the local server as transparent clips, also before
	// anything changes. The server reuses an identical render, and the project reuses
	// the asset made from it.
	const overlayAsset = (key: string) =>
		editor.media
			.getAssets()
			.find(
				(asset) =>
					asset.source?.provider === OVERLAY_PROVIDER &&
					asset.source.assetId === key,
			);
	const toRender = new Map<string, OverlayRequest>();
	for (const overlay of previewEditPlan(editor, draft).overlays) {
		const request = overlayRequest(
			overlay,
			editor.project.getActive().settings.canvasSize,
		);
		toRender.set(overlayRequestKey(request), request);
	}
	const renders: { request: OverlayRequest; key: string; file: File }[] = [];
	for (const request of toRender.values()) {
		try {
			renders.push({ request, ...(await renderOverlayFile(request, signal)) });
		} catch (cause) {
			if (signal?.aborted) throw cause;
			throw new Error(
				`Could not render the overlay “${request.text}”; nothing was changed. ${cause instanceof Error ? cause.message : ""}`.trim(),
			);
		}
	}
	const rendered = renders.filter(({ key }) => !overlayAsset(key));
	const renderedAssets = rendered.length
		? await processMediaAssets({ files: rendered.map((item) => item.file) })
		: [];
	signal?.throwIfAborted();
	if (renderedAssets.length !== rendered.length)
		throw new Error("The editor could not read the rendered overlays.");

	// From here on nothing awaits; the draft is read again, as it is now.
	const project = editor.project.getActive();
	if (
		project.metadata.id !== projectId ||
		editor.scenes.getActiveScene().id !== sceneId
	)
		throw new Error(
			"The project changed while sounds downloaded; nothing was changed.",
		);
	const production = project.production;
	if (!production) throw new Error("There is no production draft.");
	const fresh = liveDraft(production, draft.version);
	const plan = planOf(fresh);
	const resolved = previewEditPlan(editor, fresh);
	const defaults = editDefaults(
		resolveEditStyle(production, fresh).style.values,
	);
	const assetIds = new Map<string, { id: string; seconds: number }>();
	for (const { soundId } of resolved.sounds) {
		const existing = sfxAsset(soundId);
		if (existing)
			assetIds.set(soundId, {
				id: existing.id,
				seconds: existing.duration ?? getSfxSound(soundId)?.duration ?? 0,
			});
	}
	const addAssets = toAdd.map(({ item }, index) => {
		const asset = processed[index];
		const isMusic = "provider" in item;
		const command = new AddMediaAssetCommand(project.metadata.id, {
			...asset,
			source: libraryAudioSource(item, isMusic ? item.provider : "sfx-kit"),
		});
		assetIds.set(isMusic ? musicKey(item) : item.id, {
			id: command.getAssetId(),
			seconds: asset.duration ?? item.duration ?? 0,
		});
		return command;
	});
	for (const { item } of resolved.music) {
		const existing = musicAsset(item);
		if (existing)
			assetIds.set(musicKey(item), {
				id: existing.id,
				seconds: existing.duration ?? item.duration ?? 0,
			});
	}
	const overlayIds = new Map<string, { id: string; seconds: number }>();
	const addOverlayAssets = rendered.map(({ request, key }, index) => {
		const asset = renderedAssets[index];
		const command = new AddMediaAssetCommand(project.metadata.id, {
			...asset,
			name: `${request.block}: ${request.text}`,
			source: {
				provider: OVERLAY_PROVIDER,
				assetId: key,
				url: "https://github.com/heygen-com/hyperframes",
				license: "Apache-2.0",
				licenseUrl: "https://www.apache.org/licenses/LICENSE-2.0",
				attribution: `${request.block} block from the HyperFrames registry`,
			},
		});
		overlayIds.set(overlayRequestKey(request), {
			id: command.getAssetId(),
			seconds: asset.duration ?? request.seconds,
		});
		return command;
	});
	for (const { request, key } of renders) {
		const existing = overlayAsset(key);
		if (existing)
			overlayIds.set(overlayRequestKey(request), {
				id: existing.id,
				seconds: existing.duration ?? request.seconds,
			});
	}
	if (
		!resolved.overlays.every((overlay) =>
			overlayIds.has(
				overlayRequestKey(overlayRequest(overlay, project.settings.canvasSize)),
			),
		)
	)
		throw new Error(
			"The edit plan changed while overlays rendered; nothing was changed.",
		);
	// A sound or music edit added or changed during the downloads has no asset yet.
	if (
		!resolved.sounds.every(({ soundId }) => assetIds.has(soundId)) ||
		!resolved.music.every(({ item }) => assetIds.has(musicKey(item)))
	)
		throw new Error(
			"The edit plan changed while sounds downloaded; nothing was changed.",
		);

	const tracks = editor.scenes.getActiveScene().tracks;
	const canvas = project.settings.canvasSize;
	const removal = removalOf(
		plan.applied ?? { trackIds: [], elements: [], keyframes: [], replaced: [] },
		tracks,
	);
	const applied: AppliedEdits = {
		trackIds: [],
		elements: [],
		keyframes: [],
		replaced: [],
	};
	// 0. Remember this pass with the plan first: `applied` is filled in below, before
	// anything executes, and a failure later in the batch then has it undone too.
	const commands: Command[] = [
		new UpdateProductionCommand(
			withEditPlan(production, fresh.version, { ...plan, applied }),
		),
	];

	// 1. The previous pass.
	for (const keyframe of removal.keyframes)
		commands.push(
			new RemoveKeyframeCommand({
				...keyframe,
				propertyPath: keyframe.propertyPath as AnimationPath,
				valueAtPlayhead: null,
			}),
		);
	if (removal.elements.length)
		commands.push(new DeleteElementsCommand({ elements: removal.elements }));
	for (const trackId of removal.trackIds)
		commands.push(new RemoveTrackCommand(trackId));

	// The creator's keyframes the previous pass's transitions replaced come back; a
	// transition still ticked replaces them again below. `planned` is the tracks' keyframes
	// as they will be by then, so transitions are built from it.
	let planned = tracks;
	const animate = (
		ref: { trackId: string; elementId: string },
		change: (element: TimelineElement) => TimelineElement["animations"],
	) => {
		planned = updateElementInSceneTracks({
			tracks: planned,
			...ref,
			update: (element) => ({ ...element, animations: change(element) }),
		});
	};
	for (const keyframe of removal.keyframes)
		animate(keyframe, (element) =>
			withoutKeyframes(element.animations, [keyframe]),
		);
	for (const keyframe of removal.restore) {
		const restored = {
			trackId: keyframe.trackId,
			elementId: keyframe.elementId,
			propertyPath: keyframe.propertyPath as AnimationPath,
			time: mediaTimeFromSeconds({ seconds: keyframe.time }),
			value: keyframe.value,
			interpolation: keyframe.interpolation as
				| AnimationInterpolation
				| undefined,
			keyframeId: crypto.randomUUID(),
		};
		commands.push(new UpsertKeyframeCommand(restored));
		animate(restored, (element) =>
			upsertElementKeyframe({
				...restored,
				animations: element.animations,
				propertyPath: restored.propertyPath as AnimationPropertyPath,
			}),
		);
	}

	// 2. Tracks, only when needed. Each overlay track goes on top, so cards and callouts
	// sit above the picture and below the texts added after them.
	const newTrack = (type: "text" | "audio" | "video", needed: boolean) => {
		if (!needed) return null;
		const track = new AddTrackCommand(type, type === "audio" ? undefined : 0);
		commands.push(track);
		applied.trackIds.push(track.getTrackId());
		return track.getTrackId();
	};
	const cardTrack = newTrack("video", resolved.overlays.length > 0);
	const captionTrack = newTrack(
		"text",
		resolved.texts.some((text) => text.role === "caption"),
	);
	const overlayTrack = newTrack(
		"text",
		resolved.texts.some((text) => text.role !== "caption"),
	);
	const soundTrack = newTrack("audio", resolved.sounds.length > 0);
	const musicTrack = newTrack("audio", resolved.music.length > 0);

	const upsert = (keyframe: {
		trackId: string;
		elementId: string;
		propertyPath: AnimationPath;
		seconds: number;
		value: number;
	}) => {
		const keyframeId = crypto.randomUUID();
		commands.push(
			new UpsertKeyframeCommand({
				trackId: keyframe.trackId,
				elementId: keyframe.elementId,
				propertyPath: keyframe.propertyPath,
				time: mediaTimeFromSeconds({ seconds: keyframe.seconds }),
				value: keyframe.value,
				interpolation: "linear",
				keyframeId,
			}),
		);
		applied.keyframes.push({
			trackId: keyframe.trackId,
			elementId: keyframe.elementId,
			propertyPath: keyframe.propertyPath,
			keyframeId,
		});
	};

	// 3. Texts.
	for (const [index, text] of resolved.texts.entries()) {
		const trackId = text.role === "caption" ? captionTrack : overlayTrack;
		if (!trackId) continue;
		const insert = new InsertElementCommand({
			placement: { mode: "explicit", trackId },
			element: {
				...buildSubtitleTextElement({
					index,
					caption: {
						text: text.text,
						startTime: text.start,
						duration: text.duration,
						style: text.style,
					},
					canvasSize: canvas,
				}),
				...(text.highlight
					? { highlight: { ...text.highlight, color: KARAOKE_HIGHLIGHT } }
					: {}),
				...(text.outline ? { outline: text.outline } : {}),
			},
		});
		commands.push(insert);
		const elementId = insert.getElementId();
		applied.elements.push({ trackId, elementId });
		if (text.popIn)
			for (const key of popInKeyframes(POP_IN_SECONDS))
				upsert({
					trackId,
					elementId,
					propertyPath: key.path,
					seconds: key.at,
					value: key.value,
				});
	}

	// 4. Zoom punches, then transitions on the tracks as planned above.
	for (const keyframe of resolved.keyframes)
		upsert({ ...keyframe, seconds: keyframe.localSeconds });
	const replacedIds = new Set<string>();
	const byTransition = new Map<CutTransitionId, ResolvedEdits["transitions"]>();
	for (const item of resolved.transitions)
		byTransition.set(item.transition, [
			...(byTransition.get(item.transition) ?? []),
			item,
		]);
	for (const [transition, items] of byTransition) {
		const { keyframes, replaced } = buildCutTransitionKeyframes({
			tracks: planned,
			selected: items.map(({ trackId, elementId }) => ({ trackId, elementId })),
			transition,
			seconds: defaults.transitionSeconds,
			canvas,
		});
		for (const keyframe of replaced) {
			if (replacedIds.has(keyframe.keyframeId)) continue;
			replacedIds.add(keyframe.keyframeId);
			const element = findTrackInSceneTracks({
				tracks: planned,
				trackId: keyframe.trackId,
			})?.elements.find((item) => item.id === keyframe.elementId);
			const original = getElementKeyframes({
				animations: element?.animations,
			}).find((each) => each.id === keyframe.keyframeId);
			if (typeof original?.value === "number")
				applied.replaced.push({
					trackId: keyframe.trackId,
					elementId: keyframe.elementId,
					propertyPath: keyframe.propertyPath,
					time: mediaTimeToSeconds({ time: original.time }),
					value: original.value,
					interpolation: original.interpolation,
				});
			commands.push(
				new RemoveKeyframeCommand({ ...keyframe, valueAtPlayhead: null }),
			);
		}
		for (const keyframe of keyframes)
			upsert({
				...keyframe,
				seconds: mediaTimeToSeconds({ time: keyframe.time }),
			});
	}

	// 5. Cards and callouts: the rendered clips, movable like any other.
	commands.push(...addOverlayAssets);
	for (const overlay of resolved.overlays) {
		const asset = overlayIds.get(
			overlayRequestKey(overlayRequest(overlay, project.settings.canvasSize)),
		);
		if (!asset || !cardTrack) continue;
		const insert = new InsertElementCommand({
			placement: { mode: "explicit", trackId: cardTrack },
			element: buildElementFromMedia({
				mediaId: asset.id,
				mediaType: "video",
				name: `${overlay.kind === "card" ? "Card" : "Callout"}: ${overlay.text}`,
				duration: mediaTimeFromSeconds({
					seconds:
						asset.seconds > 0
							? Math.min(overlay.duration, asset.seconds)
							: overlay.duration,
				}),
				startTime: mediaTimeFromSeconds({ seconds: overlay.start }),
			}),
		});
		commands.push(insert);
		applied.elements.push({
			trackId: cardTrack,
			elementId: insert.getElementId(),
		});
	}

	// 6. Sounds.
	commands.push(...addAssets);
	for (const sound of resolved.sounds) {
		const asset = assetIds.get(sound.soundId);
		if (!asset || !soundTrack) continue;
		const element = buildElementFromMedia({
			mediaId: asset.id,
			mediaType: "audio",
			name: getSfxSound(sound.soundId)?.name ?? sound.soundId,
			duration: mediaTimeFromSeconds({ seconds: asset.seconds }),
			startTime: mediaTimeFromSeconds({ seconds: sound.start }),
		});
		const insert = new InsertElementCommand({
			placement: { mode: "explicit", trackId: soundTrack },
			element:
				element.type === "audio"
					? { ...element, volume: sound.gainDb }
					: element,
		});
		commands.push(insert);
		applied.elements.push({
			trackId: soundTrack,
			elementId: insert.getElementId(),
		});
	}

	// 7. Music: one bed, never looped, so it stops at the asset's length.
	for (const bed of resolved.music) {
		const asset = assetIds.get(musicKey(bed.item));
		if (!asset || !musicTrack) continue;
		const element = buildElementFromMedia({
			mediaId: asset.id,
			mediaType: "audio",
			name: bed.item.title,
			duration: mediaTimeFromSeconds({
				seconds:
					asset.seconds > 0
						? Math.min(bed.duration, asset.seconds)
						: bed.duration,
			}),
			startTime: mediaTimeFromSeconds({ seconds: bed.start }),
		});
		const insert = new InsertElementCommand({
			placement: { mode: "explicit", trackId: musicTrack },
			element:
				element.type === "audio" ? { ...element, volume: bed.gainDb } : element,
		});
		commands.push(insert);
		applied.elements.push({
			trackId: musicTrack,
			elementId: insert.getElementId(),
		});
	}

	editor.command.execute({ command: new EditPassCommand(commands) });
	return {
		applied: resolved.statuses.filter((status) => status.ok).length,
		failed: resolved.statuses.filter((status) => !status.ok),
		warnings: resolved.warnings,
	};
}
