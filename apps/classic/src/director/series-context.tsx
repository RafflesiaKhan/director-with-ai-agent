"use client";

import { HostedNotice, useHostedTrial } from "@/settings/feature-availability";
import Image from "next/image";
import { useEffect, useState } from "react";
import { useEditor } from "@/editor/use-editor";
import { Button } from "@/components/ui/button";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import { readSeries, selectSeries } from "./illustration-plan";
import { imageReferenceSchema } from "@/production/series";
import { z } from "zod";
import { seedGuidelines } from "@/brand-guidelines/seeds";
import { projectReferences, type Guideline } from "@/brand-guidelines/schema";
import {
	guidelineSnapshot,
	readGuideline,
	readLatestReady,
} from "@/brand-guidelines/client";

export async function openArtImage(body: object, signal?: AbortSignal) {
	const response = await fetch("/api/director/openart", {
		method: "POST",
		signal,
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(body),
	});
	const data = await response.json();
	if (!response.ok)
		throw new Error(data.error ?? "OpenArt image request failed.");
	return data.result;
}
export function SeriesContext() {
	const hosted = useHostedTrial();
	const editor = useEditor(),
		production = useEditor(
			(core) => core.project.getActiveOrNull()?.production,
		);
	const [refs, setRefs] = useState<z.infer<typeof imageReferenceSchema>[]>([]),
		[guidelines, setGuidelines] = useState(Object.values(seedGuidelines)),
		[error, setError] = useState(""),
		[busy, setBusy] = useState(false);
	useEffect(() => {
		void fetch("/api/brand-guidelines", {
			headers: { "X-OpenCut-Workspace": "1" },
		})
			.then((response) => response.json() as Promise<{ ids: string[] }>)
			.then(async ({ ids }) => {
				const loaded = await Promise.all(
					ids.map(async (id) => {
						try {
							return await readGuideline(id);
						} catch {
							return null;
						}
					}),
				);
				setGuidelines(
					loaded.filter((item): item is Guideline => Boolean(item)),
				);
			})
			.catch(() => {});
	}, []);
	const run = async (work: () => Promise<void>) => {
		setBusy(true);
		setError("");
		try {
			await work();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Series setup failed.");
		} finally {
			setBusy(false);
		}
	};
	const save = async (
		seriesId: string,
		reference?: z.infer<typeof imageReferenceSchema>,
	) => {
		const projectId = editor.project.getActiveOrNull()?.metadata.id;
		const guideline = await readLatestReady(seriesId);
		const next = selectSeries(
			editor.project.getActiveOrNull()?.production,
			seriesId,
			guidelineSnapshot(guideline),
			projectReferences(guideline),
		);
		if (reference && next.series)
			next.series = { ...next.series, references: [reference] };
		editor.command.execute({ command: new UpdateProductionCommand(next) });
		await editor.save.flush({ throwOnError: true });
		if (editor.project.getActiveOrNull()?.metadata.id !== projectId)
			throw new Error(
				"The active project changed while saving series context.",
			);
	};
	return (
		<details className="rounded-md border p-2">
			<summary className="cursor-pointer text-sm">
				Series ·{" "}
				{production?.series
					? readSeries(production).series?.name
					: "None selected"}
			</summary>
			<div className="mt-2 flex flex-col gap-2 text-sm">
				<p className="text-muted-foreground text-xs">
					Select a series bible and reference image to define the visual
					identity.
				</p>
				{!production?.series ? (
					guidelines.map((guideline) => (
						<Button
							key={guideline.id}
							size="sm"
							variant="outline"
							disabled={busy}
							onClick={() => void run(() => save(guideline.id))}
						>
							Use {guideline.identity.channelName}
						</Button>
					))
				) : (
					<>
						{production.series.references.map((ref) => (
							<Image
								unoptimized
								width={640}
								height={360}
								key={ref.id}
								src={ref.url}
								alt={`${readSeries(production).series?.name} reference: ${ref.label}`}
								className="max-h-36 self-start rounded object-contain"
							/>
						))}
						{hosted ? (
							<HostedNotice feature="OpenArt reference browsing" />
						) : (
							<Button
								size="sm"
								variant="outline"
								disabled={busy}
								onClick={() =>
									void run(async () => {
										const data = await openArtImage({
											action: "image_references",
										});
										setRefs(
											z
												.object({ references: z.array(imageReferenceSchema) })
												.parse(data).references,
										);
									})
								}
							>
								Choose an OpenArt reference
							</Button>
						)}
						{refs.length > 0 && (
							<div className="grid grid-cols-2 gap-2">
								{refs.map((ref) => (
									<button
										key={ref.id}
										type="button"
										disabled={busy}
										className="rounded border p-1 text-left text-xs focus-visible:outline focus-visible:outline-ring"
										onClick={() =>
											void run(async () => {
												if (production.series)
													await save(production.series.id, ref);
												setRefs([]);
											})
										}
									>
										<Image
											unoptimized
											width={640}
											height={360}
											src={ref.url}
											alt={ref.label}
											className="aspect-video w-full object-contain"
										/>
										<span className="break-all">{ref.label}</span>
									</button>
								))}
							</div>
						)}
					</>
				)}
				{error && (
					<p role="alert" className="text-destructive text-xs">
						{error}
					</p>
				)}
			</div>
		</details>
	);
}
