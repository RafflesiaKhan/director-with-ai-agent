"use client";

import { useState } from "react";
import { toast } from "sonner";
import { BatchCommand } from "@/commands";
import { AddClipEffectCommand } from "@/commands/timeline/element/effects/add-effect";
import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEditor } from "@/editor/use-editor";
import { EFFECT_TARGET_ELEMENT_TYPES } from "@/effects";
import { COLOR_FILTER } from "@/effects/definitions/color-filter";
import { searchLibrary, visualsOf } from "@/openfilm-library/catalogue";
import { isVisualElement } from "@/timeline";
import { buildEffectElement } from "@/timeline/element-utils";
import { EffectPreviewCanvas } from "./effect-preview-canvas";

const PAGE = 24;
const filters = visualsOf("filter");

/** Colour filters, for the selected clips or as a layer over everything. */
export function FilterGrid() {
	const editor = useEditor();
	const [query, setQuery] = useState("");
	const [count, setCount] = useState(PAGE);
	const selected = useEditor((editor) =>
		editor.selection.getSelectedElements(),
	);
	const clips = editor.timeline
		.getElementsWithTracks({ elements: selected })
		.filter(({ element }) => isVisualElement(element));
	const found = searchLibrary(filters, query);

	const add = (id: string, name: string) => {
		const params = { filter: id };
		if (!clips.length) {
			editor.timeline.insertElement({
				placement: { mode: "auto", trackType: "effect" },
				element: buildEffectElement({
					effectType: COLOR_FILTER,
					params,
					startTime: editor.playback.getCurrentTime(),
				}),
			});
			toast.success(`${name} added as a layer over the clips below it.`);
			return;
		}
		editor.command.execute({
			command: new BatchCommand(
				clips.map(
					({ track, element }) =>
						new AddClipEffectCommand({
							trackId: track.id,
							elementId: element.id,
							effectType: COLOR_FILTER,
							params,
						}),
				),
			),
		});
		toast.success(
			`${name} added to ${clips.length} ${clips.length === 1 ? "clip" : "clips"}. Undo removes it.`,
		);
	};

	return (
		<section aria-label="Colour filters" className="mt-5">
			<h3 className="text-sm font-semibold">Colour filters</h3>
			<p className="mt-1 text-xs text-muted-foreground" role="status">
				{clips.length
					? `For ${clips.length} selected ${clips.length === 1 ? "clip" : "clips"}.`
					: "No clip selected, so a filter is added as a layer over everything below it."}
			</p>
			<Input
				aria-label="Search colour filters"
				placeholder={`Search ${filters.length}`}
				className="my-2"
				value={query}
				onChange={({ currentTarget }) => {
					setQuery(currentTarget.value);
					setCount(PAGE);
				}}
			/>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-2">
				{found.slice(0, count).map(({ id, name }) => (
					<DraggableItem
						key={id}
						name={name}
						preview={
							<EffectPreviewCanvas effectType={COLOR_FILTER} filter={id} />
						}
						dragData={{
							id,
							name,
							type: "effect",
							effectType: COLOR_FILTER,
							params: { filter: id },
							targetElementTypes: EFFECT_TARGET_ELEMENT_TYPES,
						}}
						onAddToTimeline={() => add(id, name)}
						aspectRatio={1}
						isRounded
						variant="card"
						containerClassName="w-full"
					/>
				))}
			</div>
			{found.length === 0 && (
				<p className="text-sm text-muted-foreground">
					Nothing found. Try another word.
				</p>
			)}
			{found.length > count && (
				<Button
					variant="outline"
					size="sm"
					className="mt-2 w-full"
					onClick={() => setCount((value) => value + PAGE)}
				>
					Show more
				</Button>
			)}
		</section>
	);
}
