"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	ANIMATION_PRESETS,
	type AnimationEdge,
	type AnimationPresetId,
	buildAnimationPresetKeyframes,
	buildClipMotionKeyframes,
	buildCutTransitionKeyframes,
	CLIP_MOTIONS,
	type ClipMotionId,
	clipMotionKeyframes,
	CUT_TRANSITIONS,
	type CutTransitionId,
	cutPairs,
	cutStatus,
	edgeKeyframes,
	hasClipMotion,
	hasEdgeAnimation,
	MAX_ANIMATION_SECONDS,
	type PresetKeyframe,
	type PresetKeyframeRef,
	previewWindow,
	visualElementRefs,
} from "@/animation/presets";
import { BatchCommand, type Command } from "@/commands";
import {
	RemoveKeyframeCommand,
	UpdateElementsCommand,
	UpsertKeyframeCommand,
} from "@/commands/timeline";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { visualsOf } from "@/openfilm-library/catalogue";
import { LibraryPageGrid } from "@/openfilm-library/components/page-grid";
import {
	applyMotion as applyLibraryMotion,
	applyMove as applyLibraryMove,
	clearMotionBlur,
	type MotionUpdate,
} from "@/openfilm-library/motions";
import type { LibraryMotion, LibraryMove } from "@/openfilm-library/types";
import { findTrackInSceneTracks } from "@/timeline/track-element-update";
import { cn } from "@/utils/ui";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";
import type {
	ElementRef,
	SceneTracks,
	TimelineElement,
} from "@/timeline/types";

const LENGTHS = [0.3, 0.5, 1, 1.5];
const ICONS: Record<AnimationPresetId, string> = {
	fade: "◐",
	rise: "⤒",
	zoom: "⤢",
	pop: "✸",
	"slide-left": "←",
	"slide-right": "→",
	"slide-up": "↑",
	"slide-down": "↓",
	breathe: "◎",
	drift: "⇢",
	tumble: "↻",
	stomp: "⬇",
	spin: "⟳",
	drop: "⤓",
	flip: "⇋",
};
const MOTION_ICONS: Record<ClipMotionId, string> = {
	breathe: "◎",
	"zoom-out": "⊖",
	"pan-left": "⇤",
	"pan-right": "⇥",
};
const LIBRARY_ICONS: Record<string, string> = {
	"animation/in-blur": "◌",
	"animation/in-drop": "⤓",
	"animation/in-rise": "⤒",
	"animation/in-spin": "⟳",
	"animation/in-swing": "⤴",
	"animation/in-whip": "⇥",
	"animation/in-zoom-down": "⊖",
	"animation/out-blur": "◌",
	"animation/out-sink": "⤓",
	"animation/out-spin": "⟳",
	"animation/out-zoom-up": "⊕",
	"animation/loop-beat": "♥",
	"animation/loop-flicker": "ϟ",
	"animation/loop-float": "↕",
	"animation/loop-pulse": "◉",
	"animation/loop-shake": "≋",
	"animation/loop-swing": "↔",
	"transition/cut-blur": "◌",
	"transition/cut-pull-back": "⊖",
	"transition/cut-shake": "≋",
	"transition/cut-spin": "⟳",
	"transition/cut-spin-back": "⟲",
	"transition/cut-whip-down": "⇓",
	"transition/cut-whip-left": "⇐",
	"transition/cut-whip-right": "⇒",
	"transition/cut-whip-up": "⇑",
	"transition/cut-zoom-through": "⊕",
	"transition/move-flip": "⇋",
	"transition/move-push-down": "↓",
	"transition/move-push-up": "↑",
	"transition/move-spin": "↻",
};
const MOTION_PREVIEW_SECONDS = 3;
const CUT_ICONS: Record<CutTransitionId, string> = {
	dip: "◑",
	"push-left": "⇠",
	"push-right": "⇢",
	zoom: "⊙",
};

function countClips(
	tracks: SceneTracks | undefined,
	refs: ElementRef[],
	test: (element: TimelineElement) => boolean,
) {
	if (!tracks) return 0;
	return refs.filter((ref) => {
		const element = findTrackInSceneTracks({
			tracks,
			trackId: ref.trackId,
		})?.elements.find((item) => item.id === ref.elementId);
		return element && test(element);
	}).length;
}

export function TransitionsView() {
	const editor = useEditor();
	const selected = useEditor((editor) =>
		editor.selection.getSelectedElements(),
	);
	const tracks = useEditor(
		(editor) => editor.scenes.getActiveSceneOrNull()?.tracks,
	);
	const [edge, setEdge] = useState<AnimationEdge>("in");
	const [seconds, setSeconds] = useState(0.5);
	const [allClips, setAllClips] = useState(false);
	const targets = allClips && tracks ? visualElementRefs(tracks) : selected;
	const label = (count: number) => `${count} ${count === 1 ? "clip" : "clips"}`;
	const [cutScope, setCutScope] = useState<"all" | "selected">("all");
	const cuts = tracks ? cutStatus(tracks) : [];
	const cutTargets =
		cutScope === "all" ? cuts.map((cut) => cut.incoming) : selected;

	const [lastPreview, setLastPreview] = useState<{
		start: number;
		end: number;
	} | null>(null);
	const previewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	useEffect(
		() => () => {
			if (previewTimer.current) clearTimeout(previewTimer.current);
		},
		[],
	);

	/** Plays the animated span in the preview, then puts the playhead back. */
	function playPreview(window: { start: number; end: number } | null) {
		if (!window) return;
		setLastPreview(window);
		if (previewTimer.current) clearTimeout(previewTimer.current);
		const playback = editor.playback;
		const back = playback.getCurrentTime();
		const lead = 0.3;
		playback.seek({
			time: mediaTimeFromSeconds({ seconds: Math.max(0, window.start - lead) }),
		});
		playback.play();
		previewTimer.current = setTimeout(
			() => {
				playback.pause();
				playback.seek({ time: back });
				previewTimer.current = null;
			},
			(window.end - Math.max(0, window.start - lead) + lead) * 1000,
		);
	}

	/** Removes the replaced keyframes and adds the new ones as one undo step. */
	function run(
		replaced: PresetKeyframeRef[],
		keyframes: PresetKeyframe[],
		blurs: MotionUpdate[] = [],
	) {
		const commands: Command[] = [
			...(blurs.length ? [new UpdateElementsCommand({ updates: blurs })] : []),
			...replaced.map(
				(keyframe) =>
					new RemoveKeyframeCommand({ ...keyframe, valueAtPlayhead: null }),
			),
			...keyframes.map((keyframe) => new UpsertKeyframeCommand(keyframe)),
		];
		if (commands.length === 0) return;
		editor.command.execute({
			command: commands.length === 1 ? commands[0] : new BatchCommand(commands),
		});
	}

	function apply(preset: AnimationPresetId, name: string) {
		const { keyframes, replaced, applied, skipped } =
			buildAnimationPresetKeyframes({
				tracks: editor.scenes.getActiveScene().tracks,
				selected: targets,
				preset,
				edge,
				seconds,
				canvas: editor.project.getActive().settings.canvasSize,
			});
		if (!applied) {
			toast.error("Select a video, image, text or graphic clip first.");
			return;
		}
		run(
			replaced,
			keyframes,
			clearMotionBlur(editor.scenes.getActiveScene().tracks, targets, edge),
		);
		playPreview(
			previewWindow({
				tracks: editor.scenes.getActiveScene().tracks,
				refs: keyframes.slice(0, 1),
				kind: edge,
				seconds,
			}),
		);
		toast.success(
			`${name} ${edge} added to ${label(applied)}${
				skipped ? ` · ${skipped} audio or empty skipped` : ""
			}. Undo removes it.`,
		);
	}

	function applyCut(transition: CutTransitionId, name: string) {
		const sceneTracks = editor.scenes.getActiveScene().tracks;
		const { keyframes, replaced, applied } = buildCutTransitionKeyframes({
			tracks: sceneTracks,
			selected: cutTargets,
			transition,
			seconds,
			canvas: editor.project.getActive().settings.canvasSize,
		});
		if (!applied) {
			toast.error(
				"No cut found: choose a clip that starts right where another clip on its track ends.",
			);
			return;
		}
		const { outgoing, incoming } = cutPairs({
			tracks: sceneTracks,
			selected: cutTargets,
		});
		run(replaced, keyframes, [
			...clearMotionBlur(sceneTracks, outgoing, "out"),
			...clearMotionBlur(sceneTracks, incoming, "in"),
		]);
		playPreview(
			previewWindow({
				tracks: editor.scenes.getActiveScene().tracks,
				// The incoming clip's keyframes come last.
				refs: keyframes.slice(-1),
				kind: "cut",
				seconds,
			}),
		);
		toast.success(
			`${name} added at ${applied} ${applied === 1 ? "cut" : "cuts"}. Undo removes it.`,
		);
	}

	function remove(which: AnimationEdge) {
		const sceneTracks = editor.scenes.getActiveScene().tracks;
		const replaced = targets.flatMap((ref) => {
			const element = findTrackInSceneTracks({
				tracks: sceneTracks,
				trackId: ref.trackId,
			})?.elements.find((item) => item.id === ref.elementId);
			return element
				? edgeKeyframes({ element, edge: which }).map((keyframe) => ({
						...ref,
						...keyframe,
					}))
				: [];
		});
		const blurs = clearMotionBlur(sceneTracks, targets, which);
		if (replaced.length === 0 && blurs.length === 0) {
			toast.info(`No ${which} animation to remove.`);
			return;
		}
		run(replaced, [], blurs);
		toast.success(`${which === "in" ? "In" : "Out"} animation removed.`);
	}

	function applyMotion(motion: ClipMotionId, name: string) {
		const { keyframes, replaced, applied } = buildClipMotionKeyframes({
			tracks: editor.scenes.getActiveScene().tracks,
			selected: targets,
			motion,
			canvas: editor.project.getActive().settings.canvasSize,
		});
		if (!applied) {
			toast.error("Select a video, image, text or graphic clip first.");
			return;
		}
		run(replaced, keyframes);
		playPreview(
			previewWindow({
				tracks: editor.scenes.getActiveScene().tracks,
				refs: keyframes.slice(0, 1),
				kind: "motion",
				seconds: MOTION_PREVIEW_SECONDS,
			}),
		);
		toast.success(`${name} added across ${label(applied)}. Undo removes it.`);
	}

	function removeMotion() {
		const sceneTracks = editor.scenes.getActiveScene().tracks;
		const replaced = targets.flatMap((ref) => {
			const element = findTrackInSceneTracks({
				tracks: sceneTracks,
				trackId: ref.trackId,
			})?.elements.find((item) => item.id === ref.elementId);
			return element
				? clipMotionKeyframes(element).map((keyframe) => ({
						...ref,
						...keyframe,
					}))
				: [];
		});
		if (replaced.length === 0) {
			toast.info("No clip motion to remove.");
			return;
		}
		run(replaced, []);
		toast.success("Clip motion removed.");
	}

	function applyLibrary(item: LibraryMotion) {
		const updates = applyLibraryMotion({
			tracks: editor.scenes.getActiveScene().tracks,
			selected: targets,
			item,
			seconds,
			canvas: editor.project.getActive().settings.canvasSize,
		});
		if (!updates.length) {
			toast.error("Select a video, image, text or graphic clip first.");
			return;
		}
		editor.timeline.updateElements({ updates });
		playPreview(
			previewWindow({
				tracks: editor.scenes.getActiveScene().tracks,
				refs: updates.slice(0, 1),
				kind: item.slot === "loop" ? "motion" : item.slot,
				seconds: item.slot === "loop" ? MOTION_PREVIEW_SECONDS : seconds,
			}),
		);
		toast.success(
			`${item.name} added to ${label(updates.length)}. Undo removes it.`,
		);
	}

	function applyLibraryCut(item: LibraryMove) {
		const { updates, incoming } = applyLibraryMove({
			tracks: editor.scenes.getActiveScene().tracks,
			selected: cutTargets,
			item,
			seconds,
			canvas: editor.project.getActive().settings.canvasSize,
		});
		if (!updates.length) {
			toast.error(
				"No cut found: choose a clip that starts right where another clip on its track ends.",
			);
			return;
		}
		editor.timeline.updateElements({ updates });
		playPreview(
			previewWindow({
				tracks: editor.scenes.getActiveScene().tracks,
				refs: incoming.slice(-1),
				kind: "cut",
				seconds,
			}),
		);
		toast.success(
			`${item.name} added at ${incoming.length} ${incoming.length === 1 ? "cut" : "cuts"}. Undo removes it.`,
		);
	}

	const chosenCuts =
		cutScope === "all"
			? cuts
			: cuts.filter((cut) =>
					selected.some((ref) => ref.elementId === cut.incoming.elementId),
				);
	/** A see-through transition clip is centred on each cut, or on the playhead without one. */
	const transitionStarts = (length: number) =>
		(chosenCuts.length
			? chosenCuts.map((cut) => cut.at)
			: [mediaTimeToSeconds({ time: editor.playback.getCurrentTime() })]
		).map((at) =>
			mediaTimeFromSeconds({ seconds: Math.max(0, at - length / 2) }),
		);

	const clipMotions = visualsOf("clip-motion");
	const inCount = countClips(tracks, targets, (element) =>
		hasEdgeAnimation({ element, edge: "in" }),
	);
	const outCount = countClips(tracks, targets, (element) =>
		hasEdgeAnimation({ element, edge: "out" }),
	);
	const motionCount = countClips(tracks, targets, hasClipMotion);
	const cutsDone = cuts.filter((cut) => cut.hasTransition).length;

	return (
		<div className="relative flex h-full flex-col overflow-y-auto p-4">
			<h2 className="text-sm font-semibold">Animations</h2>
			<p className="mt-1 text-sm text-muted-foreground">
				Animate clips as they appear or leave. A new animation replaces the one
				already on that edge.
			</p>
			<fieldset className="mt-4 flex gap-1 rounded-lg bg-muted/40 p-1">
				<legend className="sr-only">Apply to</legend>
				{([false, true] as const).map((value) => (
					<Button
						key={String(value)}
						type="button"
						variant={allClips === value ? "secondary" : "ghost"}
						size="sm"
						className="h-8 flex-1"
						aria-pressed={allClips === value}
						onClick={() => setAllClips(value)}
					>
						{value ? "All clips" : "Selected clips"}
					</Button>
				))}
			</fieldset>
			<fieldset className="mt-2 flex gap-1 rounded-lg bg-muted/40 p-1">
				<legend className="sr-only">When</legend>
				{(["in", "out"] as const).map((value) => (
					<Button
						key={value}
						type="button"
						variant={edge === value ? "secondary" : "ghost"}
						size="sm"
						className="h-8 flex-1"
						aria-pressed={edge === value}
						onClick={() => setEdge(value)}
					>
						{value === "in" ? "In (start)" : "Out (end)"}
					</Button>
				))}
			</fieldset>
			<fieldset className="mt-2 flex flex-wrap items-center gap-1">
				<legend className="sr-only">Length</legend>
				<span className="mr-1 text-xs text-muted-foreground">Length</span>
				{LENGTHS.map((value) => (
					<Button
						key={value}
						type="button"
						variant={seconds === value ? "secondary" : "outline"}
						size="sm"
						className="h-7 rounded-full px-2.5 text-xs"
						aria-pressed={seconds === value}
						onClick={() => setSeconds(value)}
					>
						{value} s
					</Button>
				))}
			</fieldset>
			<p className="mt-3 text-xs text-muted-foreground" role="status">
				{targets.length
					? `${label(targets.length)} · ${inCount} with In, ${outCount} with Out.`
					: "Select clips on the timeline, or choose All clips."}
			</p>
			<div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2">
				{ANIMATION_PRESETS.map(({ id, name }) => (
					<Button
						key={id}
						variant="outline"
						className="h-16 flex-col gap-1 rounded-xl px-1"
						disabled={targets.length === 0}
						onClick={() => apply(id, name)}
					>
						<span className="text-xl leading-none" aria-hidden="true">
							{ICONS[id]}
						</span>
						<span className="text-xs">{name}</span>
					</Button>
				))}
				<LibraryTiles
					items={clipMotions.filter((item) => item.slot === edge)}
					className="h-16"
					disabled={targets.length === 0}
					onPick={applyLibrary}
				/>
			</div>
			<div className="mt-2 flex gap-2">
				<Button
					variant="ghost"
					size="sm"
					className="flex-1"
					disabled={!lastPreview}
					onClick={() => playPreview(lastPreview)}
				>
					Play last
				</Button>
				<Button
					variant="ghost"
					size="sm"
					className="flex-1"
					disabled={inCount === 0}
					onClick={() => remove("in")}
				>
					Remove In
				</Button>
				<Button
					variant="ghost"
					size="sm"
					className="flex-1"
					disabled={outCount === 0}
					onClick={() => remove("out")}
				>
					Remove Out
				</Button>
			</div>

			<h3 className="mt-5 text-sm font-semibold">During clip</h3>
			<p className="mt-1 text-xs text-muted-foreground">
				Slow motion across the whole clip, for the selected or all clips. It
				keeps fades; In/Out zooms added afterwards continue from the motion.
			</p>
			<p className="mt-2 text-xs text-muted-foreground" role="status">
				{targets.length
					? `${motionCount} of ${label(targets.length)} with motion.`
					: "Select clips on the timeline, or choose All clips."}
			</p>
			<div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2">
				{CLIP_MOTIONS.map(({ id, name }) => (
					<Button
						key={id}
						variant="outline"
						className="h-16 flex-col gap-1 rounded-xl px-1"
						disabled={targets.length === 0}
						onClick={() => applyMotion(id, name)}
					>
						<span className="text-xl leading-none" aria-hidden="true">
							{MOTION_ICONS[id]}
						</span>
						<span className="text-xs">{name}</span>
					</Button>
				))}
				<LibraryTiles
					items={clipMotions.filter((item) => item.slot === "loop")}
					className="h-16"
					disabled={targets.length === 0}
					onPick={applyLibrary}
				/>
			</div>
			<Button
				variant="ghost"
				size="sm"
				className="mt-2"
				disabled={motionCount === 0}
				onClick={removeMotion}
			>
				Remove motion
			</Button>

			<h3 className="mt-5 text-sm font-semibold">Between clips</h3>
			<p className="mt-1 text-xs text-muted-foreground">
				The clip before a cut animates out and the next one animates in, sharing
				the length. Clips play one after the other, so this is not an
				overlapping crossfade.
			</p>
			<fieldset className="mt-2 flex gap-1 rounded-lg bg-muted/40 p-1">
				<legend className="sr-only">Which cuts</legend>
				{(["all", "selected"] as const).map((value) => (
					<Button
						key={value}
						type="button"
						variant={cutScope === value ? "secondary" : "ghost"}
						size="sm"
						className="h-8 flex-1"
						aria-pressed={cutScope === value}
						onClick={() => setCutScope(value)}
					>
						{value === "all" ? `All cuts (${cuts.length})` : "Before selected"}
					</Button>
				))}
			</fieldset>
			<p className="mt-2 text-xs text-muted-foreground" role="status">
				{cuts.length
					? `Transitions at ${cutsDone} of ${cuts.length} cuts. Click a cut to play it.`
					: "No cuts: a cut is where a clip starts as the one before it on its track ends."}
			</p>
			{cuts.length > 0 && (
				<div className="mt-2 flex flex-wrap gap-1">
					{cuts.map((cut, index) => (
						<Button
							key={`${cut.incoming.trackId}:${cut.incoming.elementId}`}
							type="button"
							size="sm"
							variant={cut.hasTransition ? "secondary" : "outline"}
							className="h-7 min-w-8 rounded-full px-2 text-xs tabular-nums"
							title={`Cut ${index + 1} at ${cut.at.toFixed(1)} s${cut.hasTransition ? " · has a transition" : " · no transition"}`}
							aria-label={`Play cut ${index + 1}${cut.hasTransition ? ", has a transition" : ", no transition"}`}
							onClick={() =>
								playPreview({
									start: cut.at - seconds / 2,
									end: cut.at + seconds / 2,
								})
							}
						>
							{cut.hasTransition ? "✓ " : ""}
							{index + 1}
						</Button>
					))}
				</div>
			)}
			<div className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
				{CUT_TRANSITIONS.map(({ id, name }) => (
					<Button
						key={id}
						variant="outline"
						className="h-14 flex-col gap-1 rounded-xl"
						disabled={cutTargets.length === 0}
						onClick={() => applyCut(id, name)}
					>
						<span className="text-lg leading-none" aria-hidden="true">
							{CUT_ICONS[id]}
						</span>
						<span className="text-xs">{name}</span>
					</Button>
				))}
				<LibraryTiles
					items={visualsOf("move")}
					className="h-14"
					disabled={cutTargets.length === 0}
					onPick={applyLibraryCut}
				/>
			</div>
			<LibraryPageGrid
				kind="transition"
				title="Covering transitions"
				about="A drawn picture, such as ink or doors, covers the cut and opens on the next clip. It is its own clip above the cut."
				where={
					chosenCuts.length
						? `Goes over ${chosenCuts.length} ${chosenCuts.length === 1 ? "cut" : "cuts"}.`
						: "No cut chosen, so it goes at the playhead."
				}
				startTimes={transitionStarts}
			/>
			<p className="mt-3 text-xs text-muted-foreground">
				Animations are keyframes: fine-tune them in Properties. Replacing or
				removing clears position, scale, rotation and opacity keyframes in the
				first or last {MAX_ANIMATION_SECONDS} s (or half a short clip).
			</p>
		</div>
	);
}

/** Library motions as tiles, to follow the panel's own ones in the same grid. */
function LibraryTiles<T extends { id: string; name: string; about: string }>({
	items,
	className,
	disabled,
	onPick,
}: {
	items: T[];
	className: string;
	disabled: boolean;
	onPick: (item: T) => void;
}) {
	return items.map((item) => (
		<Button
			key={item.id}
			variant="outline"
			className={cn("flex-col gap-1 rounded-xl px-1", className)}
			title={item.about}
			disabled={disabled}
			onClick={() => onPick(item)}
		>
			<span className="text-xl leading-none" aria-hidden="true">
				{LIBRARY_ICONS[item.id]}
			</span>
			<span className="text-xs">{item.name}</span>
		</Button>
	));
}
