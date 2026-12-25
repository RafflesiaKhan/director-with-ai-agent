"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { findTrackInSceneTracks } from "@/timeline/track-element-update";
import { visualsOf } from "../catalogue";
import { applyMotion } from "../motions";
import type { LibraryMotion } from "../types";
import { SourceSwitch } from "./source-switch";

const SLOTS = [
	{ id: "in", name: "In" },
	{ id: "loop", name: "Loop" },
	{ id: "out", name: "Out" },
] as const;

/** Motions sized to the words, for the text clips selected on the timeline. */
export function LibraryTextMotions() {
	const editor = useEditor();
	const selected = useEditor((editor) =>
		editor.selection.getSelectedElements(),
	);
	const tracks = useEditor(
		(editor) => editor.scenes.getActiveSceneOrNull()?.tracks,
	);
	const [slot, setSlot] = useState<LibraryMotion["slot"]>("in");
	const texts = selected.filter((ref) =>
		tracks
			? findTrackInSceneTracks({
					tracks,
					trackId: ref.trackId,
				})?.elements.some(
					({ id, type }) => id === ref.elementId && type === "text",
				)
			: false,
	);
	const apply = (item: LibraryMotion) => {
		const updates = applyMotion({
			tracks: editor.scenes.getActiveScene().tracks,
			selected: texts,
			item,
			canvas: editor.project.getActive().settings.canvasSize,
		});
		if (!updates.length) return;
		editor.timeline.updateElements({ updates });
		toast.success(
			`${item.name} added to ${updates.length} text ${updates.length === 1 ? "clip" : "clips"}. Undo removes it.`,
		);
	};
	return (
		<section aria-label="Text motions" className="mt-5">
			<h3 className="text-sm font-semibold">Text motions</h3>
			<p className="mt-1 mb-2 text-xs text-muted-foreground" role="status">
				{texts.length
					? `For ${texts.length} selected text ${texts.length === 1 ? "clip" : "clips"}. Remove them in Animations.`
					: "Select a text clip on the timeline first."}
			</p>
			<SourceSwitch
				label="When"
				options={[...SLOTS]}
				value={slot}
				onChange={setSlot}
			/>
			<div className="mt-2 flex flex-wrap gap-1">
				{visualsOf("text-motion")
					.filter((item) => item.slot === slot)
					.map((item) => (
						<Button
							key={item.id}
							variant="outline"
							size="sm"
							className="h-8 rounded-full px-3 text-xs"
							title={item.about}
							disabled={!texts.length}
							onClick={() => apply(item)}
						>
							{item.name}
						</Button>
					))}
			</div>
		</section>
	);
}
