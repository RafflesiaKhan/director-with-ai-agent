"use client";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import { useEditor } from "@/editor/use-editor";
import type { Production, StoryScene } from "@/production/contract";
import {
	approveShotList,
	editShot,
	shotDurations,
	shotPaceReport,
} from "@/production/shots";

const KIND_LABELS = {
	"new-image": "New image",
	variant: "Variant",
	crop: "Crop",
	card: "Card",
} as const;

/** The creator's review of one scene's shot list: edit descriptions, then approve. */
export function ShotList({
	scene,
	version,
}: {
	scene: StoryScene;
	version: number;
}) {
	const editor = useEditor();
	const pacing = useEditor(
		(core) =>
			core.project.getActiveOrNull()?.production?.series?.guidelineSnapshot
				?.pacing,
	);
	const [error, setError] = useState("");
	const shots = scene.shots;
	if (!shots?.length)
		return (
			<p className="text-muted-foreground text-xs">
				No shot list yet. Ask Director to write the shot list for this scene.
			</p>
		);
	const seconds = shotDurations(shots, {
		estimatedSeconds: scene.measuredSeconds ?? scene.estimatedSeconds,
		wordCount: shots[shots.length - 1].lastWord + 1,
		words: scene.voiceover?.words,
	});
	const problems = new Map(
		shotPaceReport(seconds, pacing).map((item) => [item.shot, item.problem]),
	);
	const apply = (change: (production: Production) => Production) => {
		const production = editor.project.getActive().production;
		if (!production) return;
		try {
			editor.command.execute({
				command: new UpdateProductionCommand(change(production)),
			});
			setError("");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Could not save.");
		}
	};
	return (
		<section
			aria-label="Shot list"
			className="flex flex-col gap-2 rounded border p-2 text-xs"
		>
			<div className="flex items-center justify-between gap-2">
				<p className="font-medium">
					Shot list · {shots.length} shots
					{problems.size > 0 && ` · ${problems.size} outside the pace`}
				</p>
				{scene.shotsApproved ? (
					<span className="text-muted-foreground">Approved</span>
				) : (
					<Button
						size="sm"
						variant="outline"
						onClick={() =>
							apply((production) =>
								approveShotList(production, version, scene.id),
							)
						}
					>
						Approve shot list
					</Button>
				)}
			</div>
			<ol className="flex flex-col gap-2">
				{shots.map((shot, index) => {
					const problem = problems.get(index + 1);
					return (
						<li key={shot.id} className="rounded bg-muted/30 p-2">
							<p className="flex flex-wrap gap-x-2">
								<span className="font-medium">
									{index + 1}. {KIND_LABELS[shot.kind]}
								</span>
								<span
									className={
										problem ? "text-destructive" : "text-muted-foreground"
									}
								>
									{seconds[index]}s{problem ? ` · ${problem}` : ""}
								</span>
								{shot.sourceShotId && (
									<span className="text-muted-foreground">
										from shot {shot.sourceShotId.replace("shot-", "")}
									</span>
								)}
							</p>
							<p className="mt-1 italic break-words">“{shot.text}”</p>
							{shot.kind === "card" && (
								<input
									aria-label={`Shot ${index + 1} card text`}
									className="mt-1 h-7 w-full rounded border bg-input px-2"
									defaultValue={shot.cardText}
									onBlur={(event) => {
										const value = event.target.value.trim();
										if (value && value !== shot.cardText)
											apply((production) =>
												editShot(production, version, scene.id, shot.id, {
													cardText: value,
												}),
											);
									}}
								/>
							)}
							<textarea
								aria-label={`Shot ${index + 1} visual`}
								className="mt-1 min-h-12 w-full rounded border bg-input p-2"
								defaultValue={shot.visual}
								onBlur={(event) => {
									const value = event.target.value.trim();
									if (value !== shot.visual)
										apply((production) =>
											editShot(production, version, scene.id, shot.id, {
												visual: value,
											}),
										);
								}}
							/>
						</li>
					);
				})}
			</ol>
			{error && (
				<p className="text-destructive" role="alert">
					{error}
				</p>
			)}
		</section>
	);
}
