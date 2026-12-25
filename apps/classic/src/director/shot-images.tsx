"use client";

import { HostedNotice, useHostedTrial } from "@/settings/feature-availability";
import { useRef, useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import type { EditorCore } from "@/core";
import { illustrationGuidance } from "@/director/illustration-plan";
import { useEditor } from "@/editor/use-editor";
import { processMediaAssets } from "@/media/processing";
import type { ProductionDraft, ShotImage } from "@/production/contract";
import { imageReferenceSchema } from "@/production/series";
import { planShotRun, shotPrompt, withShotImage } from "@/production/shot-run";
import {
	DEFAULT_IMAGE_MODEL,
	IMAGE_MODELS,
	type ImageModelId,
} from "./image-models";
import { openArtImage } from "./series-context";
import { placeShots } from "./shot-placement";
import { placementReadiness } from "@/production/shot-placement";

const quoteResult = z.object({ quoteId: z.string(), credits: z.number() });
const startResult = z.object({ historyId: z.string() });
const checkResult = z.object({
	status: z.string(),
	pollAfterSeconds: z.number().optional(),
	error: z.string().optional(),
});

const wait = (seconds: number, signal: AbortSignal) =>
	new Promise<void>((resolve, reject) => {
		const timer = setTimeout(resolve, seconds * 1000);
		signal.addEventListener("abort", () => {
			clearTimeout(timer);
			reject(new Error("Stopped. Finished images were kept."));
		});
	});

const base64 = (blob: Blob) =>
	new Promise<string>((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
		reader.onerror = () => reject(new Error("Could not read the image."));
		reader.readAsDataURL(blob);
	});

function current(editor: EditorCore, version: number) {
	const production = editor.project.getActive().production;
	const draft = production?.drafts.find((item) => item.version === version);
	if (!production || !draft) throw new Error("The draft changed; run stopped.");
	return { production, draft };
}

/** One shot: quote, start, wait, download, import, save; uploads it if a variant needs it. */
async function generateShot({
	editor,
	version,
	job,
	model,
	signal,
	progress,
}: {
	editor: EditorCore;
	version: number;
	job: ReturnType<typeof planShotRun>["jobs"][number];
	model: ImageModelId;
	signal: AbortSignal;
	progress: (message: string) => void;
}) {
	const { production, draft } = current(editor, version);
	const scene = draft.scenes.find((item) => item.id === job.sceneId);
	const shot = scene?.shots?.find((item) => item.id === job.shotId);
	if (!scene || !shot)
		throw new Error("A planned shot disappeared; run stopped.");
	const snapshot = production.series?.guidelineSnapshot;
	const projectId = snapshot?.openartProjectId;
	const source = scene.shots?.find((item) => item.id === job.sourceShotId);
	if (job.kind === "variant" && !source?.image?.reference)
		throw new Error(
			`Shot ${shot.id} needs its source picture uploaded first; run stopped.`,
		);
	const references =
		job.kind === "variant" && source?.image?.reference
			? [source.image.reference]
			: (production.series?.references ?? []);
	const quote = quoteResult.parse(
		await openArtImage(
			{
				action: "image_quote",
				key: `${editor.project.getActive().metadata.id}:${scene.id}:${shot.id}:${model}`,
				prompt: shotPrompt(scene, shot, illustrationGuidance(production) ?? ""),
				ratio: draft.brief.ratio,
				references,
				model,
				...(projectId ? { projectId } : {}),
			},
			signal,
		),
	);
	const { historyId } = startResult.parse(
		await openArtImage(
			{ action: "image_start", quoteId: quote.quoteId },
			signal,
		),
	);
	for (;;) {
		const check = checkResult.parse(
			await openArtImage({ action: "image_check", historyId }, signal),
		);
		if (check.status === "COMPLETED" && !check.error) break;
		if (check.error || ["FAILED", "CANCELLED"].includes(check.status))
			throw new Error(
				`OpenArt could not make shot ${shot.id}: ${check.error ?? check.status}. Run stopped; nothing was resubmitted.`,
			);
		progress(`Waiting for OpenArt on ${scene.name ?? scene.id} ${shot.id}…`);
		await wait(check.pollAfterSeconds ?? 5, signal);
	}
	const download = await fetch("/api/director/openart", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ action: "image_download", historyId }),
		signal,
	});
	const blob = await download.blob();
	if (!download.ok || !blob.type.startsWith("image/"))
		throw new Error("Could not download the finished image.");
	const [processed] = await processMediaAssets({
		files: [
			new File([blob], `${scene.name ?? "Scene"} · ${shot.id}.png`, {
				type: blob.type,
			}),
		],
	});
	const asset =
		processed &&
		(await editor.media.addMediaAsset({
			projectId: editor.project.getActive().metadata.id,
			asset: processed,
		}));
	if (!asset) throw new Error("The image could not be stored in the project.");
	const image: ShotImage = {
		assetId: asset.id,
		historyId,
		model,
		credits: quote.credits,
	};
	// A later variant starts from this picture, so OpenArt needs it as a reference.
	const needed = scene.shots?.some(
		(item) => item.kind === "variant" && item.sourceShotId === shot.id,
	);
	if (needed) {
		const { reference } = z.object({ reference: imageReferenceSchema }).parse(
			await openArtImage(
				{
					action: "image_upload",
					filename: `${scene.id}-${shot.id}.png`,
					contentType: blob.type,
					data: await base64(blob),
					...(projectId ? { projectId } : {}),
				},
				signal,
			),
		);
		image.reference = reference;
	}
	const latest = current(editor, version).production;
	editor.command.execute({
		command: new UpdateProductionCommand(
			withShotImage(latest, version, scene.id, shot.id, image),
		),
	});
	await editor.save.flush({ throwOnError: true });
	return quote.credits;
}

export function ShotImages({ draft }: { draft: ProductionDraft }) {
	const hosted = useHostedTrial();
	const editor = useEditor();
	const references = useEditor(
		(core) => core.project.getActiveOrNull()?.production?.series?.references,
	);
	const tracks = useEditor(
		(core) => core.scenes.getActiveSceneOrNull()?.tracks,
	);
	const timelineIds = new Set(
		tracks
			? [tracks.main, ...tracks.overlay, ...tracks.audio].flatMap((track) =>
					track.elements.map((item) => item.id),
				)
			: [],
	);
	const [model, setModel] = useState<ImageModelId>(DEFAULT_IMAGE_MODEL);
	const [perImage, setPerImage] = useState<number | null>(null);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const controller = useRef<AbortController | null>(null);
	const run = planShotRun(draft);
	if (!draft.scenes.some((scene) => scene.shots?.length)) return null;
	const quoteNow = async () => {
		setBusy(true);
		setMessage("Asking OpenArt for a price…");
		try {
			const quote = quoteResult.parse(
				await openArtImage({
					action: "image_quote",
					key: `price-check:${model}`,
					prompt: "Price check for one shot image.",
					ratio: draft.brief.ratio,
					references: references ?? [],
					model,
				}),
			);
			setPerImage(quote.credits);
			setMessage("");
		} catch (cause) {
			setMessage(
				cause instanceof Error ? cause.message : "No price available.",
			);
		} finally {
			setBusy(false);
		}
	};
	const start = async () => {
		controller.current = new AbortController();
		const signal = controller.current.signal;
		setBusy(true);
		let spent = 0;
		try {
			for (const [index, job] of run.jobs.entries()) {
				signal.throwIfAborted();
				setMessage(`Image ${index + 1} of ${run.jobs.length}…`);
				spent += await generateShot({
					editor,
					version: draft.version,
					job,
					model,
					signal,
					progress: setMessage,
				});
			}
			setMessage(
				`Finished ${run.jobs.length} images for ${spent} credits (quoted). Images are in the project's media and saved on their shots.`,
			);
		} catch (cause) {
			setMessage(
				`${cause instanceof Error ? cause.message : "The run stopped."} ${spent} credits used so far.`,
			);
		} finally {
			setBusy(false);
			controller.current = null;
		}
	};
	const total = perImage === null ? null : perImage * run.jobs.length;
	const placeable = draft.scenes.filter(
		(scene) => placementReadiness(scene, timelineIds).ready,
	).length;
	return (
		<section
			aria-label="Shot images"
			className="mt-3 flex flex-col gap-2 rounded-md border p-2 text-xs"
		>
			<p className="font-medium">Shot images</p>
			<p className="text-muted-foreground" role="status">
				{run.newImages} new images and {run.variants} variants to generate;{" "}
				{run.free} crops and cards are free; {run.done} already done.
				{run.waiting > 0 &&
					` ${run.waiting} shot lists still need your approval.`}
			</p>
			{hosted ? (
				<HostedNotice feature="OpenArt shot image generation" />
			) : (
				<>
					<label className="flex flex-col gap-1">
						<span>Image model (one model for the whole run)</span>
						<select
							className="h-8 rounded-md border bg-input px-2"
							value={model}
							disabled={busy}
							onChange={(event) => {
								setModel(event.target.value as ImageModelId);
								setPerImage(null);
							}}
						>
							{IMAGE_MODELS.map((item) => (
								<option key={item.id} value={item.id}>
									{item.name} — {item.goodFor}
								</option>
							))}
						</select>
					</label>
					{run.jobs.length > 0 &&
						(total === null ? (
							<Button
								size="sm"
								variant="outline"
								disabled={busy}
								onClick={quoteNow}
							>
								Get price
							</Button>
						) : (
							<>
								<p role="status">
									About {total} credits: {perImage} per image ×{" "}
									{run.jobs.length} images (OpenArt's live price; each image is
									quoted again before it starts).
								</p>
								<div className="flex gap-2">
									<Button size="sm" disabled={busy} onClick={start}>
										{`Start ${run.jobs.length} images`}
									</Button>
									{busy && (
										<Button
											size="sm"
											variant="outline"
											onClick={() => controller.current?.abort()}
										>
											Stop
										</Button>
									)}
								</div>
							</>
						))}
				</>
			)}
			{placeable > 0 && (
				<Button
					size="sm"
					variant="outline"
					disabled={busy}
					onClick={() => {
						try {
							const result = placeShots(editor, draft);
							setMessage(
								`Placed ${result.shots} shots for ${result.scenes} scenes on new tracks above the scene images. Undo removes them.`,
							);
						} catch (cause) {
							setMessage(
								cause instanceof Error ? cause.message : "Placement failed.",
							);
						}
					}}
				>
					{`Place shots on the timeline (${placeable} scenes)`}
				</Button>
			)}
			{message && <p role="status">{message}</p>}
		</section>
	);
}
