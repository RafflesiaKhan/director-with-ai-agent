"use client";

import { useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { Button } from "@/components/ui/button";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { colors } from "@/data/colors/solid";
import { buildColourUpdates, type ColourTarget } from "../selection";

const swatches = colors.filter(
	(_, index) => index < 2 || (index - 7) % 11 === 0,
);

export function ColoursView() {
	const editor = useEditor();
	const tracks = useEditor((editor) => editor.scenes.getActiveScene().tracks);
	const selected = useEditor((editor) =>
		editor.selection.getSelectedElements(),
	);
	const [target, setTarget] = useState<ColourTarget>("fill");
	const [colour, setColour] = useState("#2b7fff");
	const { updates, skipped } = buildColourUpdates({
		tracks,
		selected,
		target,
		colour,
	});
	return (
		<div className="flex h-full flex-col">
			<div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">
				<h2 className="text-sm font-semibold">Colours</h2>
				<p className="text-sm text-muted-foreground">
					Apply a colour to selected native graphics or text.
				</p>
				<div className="space-y-2 text-sm">
					<label htmlFor="colour-property">Change</label>
					<Select
						value={target}
						onValueChange={(value) => setTarget(value as ColourTarget)}
					>
						<SelectTrigger id="colour-property" aria-label="Colour property">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							<SelectItem value="fill">Graphic fill / text colour</SelectItem>
							<SelectItem value="stroke">Graphic stroke</SelectItem>
						</SelectContent>
					</Select>
				</div>
				<label className="flex items-center justify-between gap-2 text-sm">
					Custom colour <span>{colour.toUpperCase()}</span>
					<input
						type="color"
						aria-label="Custom colour"
						value={colour}
						onChange={(event) => setColour(event.target.value)}
						className="h-11 w-11 cursor-pointer rounded border bg-background"
					/>
				</label>
				<fieldset
					className="grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-2"
					aria-label="Colour swatches"
				>
					{swatches.map((value) => (
						<button
							key={value}
							type="button"
							aria-label={`Choose ${value}`}
							title={value}
							aria-pressed={colour === value}
							onClick={() => setColour(value)}
							className="h-11 rounded-md border-2 border-muted-foreground/40 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-2"
							style={{ backgroundColor: value }}
						>
							{colour === value && (
								<span
									className="rounded bg-background px-1 text-foreground"
									aria-hidden="true"
								>
									✓
								</span>
							)}
						</button>
					))}
				</fieldset>
				<p className="text-xs text-muted-foreground">
					Stroke colour keeps the existing width; enable Stroke in Properties to
					make it visible. Animated colours use the keyframe controls in
					Properties. Imported images and icons keep their original pixels.
				</p>
			</div>
			<div className="shrink-0 space-y-2 border-t p-3">
				<Button
					className="w-full"
					disabled={updates.length === 0}
					onClick={() => {
						const current = buildColourUpdates({
							tracks: editor.scenes.getActiveScene().tracks,
							selected: editor.selection.getSelectedElements(),
							target,
							colour,
						});
						editor.timeline.updateElements({ updates: current.updates });
					}}
				>
					Apply to {updates.length} selected{" "}
					{updates.length === 1 ? "item" : "items"}
				</Button>
				<p className="text-xs text-muted-foreground" role="status">
					{selected.length} selected · {skipped} unsupported or animated
					skipped. Unchanged items need no update.
				</p>
			</div>
		</div>
	);
}
