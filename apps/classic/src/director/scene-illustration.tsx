"use client";

import { HostedNotice, useHostedTrial } from "@/settings/feature-availability";
import { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import type { StoryScene } from "@/production/contract";
import type { OutputPlan } from "./batch-runner";
import { imageJobSchema, withGenerationLock } from "./generation-state";
import {
	imageJobKey,
	promptReferences,
	sceneGeneration,
} from "./scene-generation";
import { useGenerationJob } from "./use-generation-job";

type SceneIllustrationProps = {
	scene: StoryScene;
	version: number;
	ratio: string;
	onPrepare?: () => void;
};

export function SceneIllustration({
	scene,
	version,
	ratio,
	onPrepare,
}: SceneIllustrationProps) {
	const hosted = useHostedTrial();
	const editor = useEditor(),
		projectId = useEditor(
			(e) => e.project.getActiveOrNull()?.metadata.id ?? "none",
		),
		classicSceneId = useEditor(
			(e) => e.scenes.getActiveSceneOrNull()?.id ?? "none",
		);
	const seriesReferences = useEditor(
		(e) => e.project.getActiveOrNull()?.production?.series?.references,
	);
	const references = useMemo(
		() => promptReferences(scene, seriesReferences),
		[scene, seriesReferences],
	);
	const service = useMemo(
		() =>
			sceneGeneration(editor, {
				projectId,
				classicSceneId,
				version,
				sceneId: scene.id,
			}),
		[editor, projectId, classicSceneId, version, scene.id],
	);
	const key = imageJobKey(
		{ projectId, classicSceneId, version, sceneId: scene.id },
		scene,
		{ version, brief: { ratio } },
		references.map((item) => item.id),
	);
	const {
		job,
		error: historyError,
		loaded,
	} = useGenerationJob(key, imageJobSchema);
	const [quote, setQuote] = useState<OutputPlan>(),
		[busy, setBusy] = useState(false),
		[error, setError] = useState("");
	const controller = useRef<AbortController | null>(null),
		running = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: source identity invalidates the quote and in-flight request.
	useEffect(() => {
		setQuote(undefined);
		setError("");
		return () => controller.current?.abort();
	}, [key]);
	const run = async (work: (signal: AbortSignal) => Promise<unknown>) => {
		if (running.current) return;
		running.current = true;
		setBusy(true);
		setError("");
		const active = new AbortController();
		controller.current = active;
		try {
			await withGenerationLock(projectId, () => work(active.signal));
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Image action failed.");
		} finally {
			running.current = false;
			setBusy(false);
			controller.current = null;
		}
	};
	useEffect(() => {
		if (
			hosted ||
			!job?.historyId ||
			!["PENDING", "RUNNING"].includes(job.status) ||
			error ||
			historyError
		)
			return;
		const active = new AbortController();
		const timer = setTimeout(
			() => {
				void (async () => {
					const locks = await navigator.locks?.query();
					if (
						locks?.held?.some(
							(lock) => lock.name === `opencut-generation:${projectId}`,
						)
					)
						return;
					await service.checkImage(active.signal);
				})().catch((cause) => {
					if (!active.signal.aborted)
						setError(
							cause instanceof Error
								? cause.message
								: "Image status unavailable.",
						);
				});
			},
			Math.max(5, job.pollAfterSeconds ?? 5) * 1000,
		);
		return () => {
			clearTimeout(timer);
			active.abort();
		};
	}, [hosted, job, service, projectId, error, historyError]);
	const prompt = scene.prompts.at(-1),
		matches = references.length > 0;
	return (
		<div className="flex flex-col gap-2 rounded border p-2 text-xs">
			<p className="font-medium">Scene illustration</p>
			{hosted && <HostedNotice feature="OpenArt scene image generation" />}
			{!prompt ? (
				<Button
					size="sm"
					variant="outline"
					disabled={!onPrepare || busy}
					onClick={onPrepare}
				>
					Prepare illustration prompt
				</Button>
			) : (
				<>
					<details>
						<summary className="cursor-pointer">
							Nano Banana Pro · Prompt {scene.prompts.length}
						</summary>
						<p className="mt-2 whitespace-pre-wrap break-words">
							{prompt.text}
						</p>
					</details>
					{!hosted && !matches && !scene.acceptedAssetId && (
						<p>
							Select its series reference or prepare an updated prompt before
							generating.
						</p>
					)}
					{!hosted && !job?.attempted && !scene.acceptedAssetId && (
						<Button
							size="sm"
							variant="outline"
							disabled={
								!loaded ||
								busy ||
								!matches ||
								!scene.elementId ||
								Boolean(historyError)
							}
							onClick={() =>
								void run(async () => setQuote(await service.prepareImage()))
							}
						>
							Quote one image
						</Button>
					)}
					{!hosted && quote && quote.key === key && !job?.attempted && (
						<Button
							size="sm"
							disabled={busy}
							onClick={() =>
								void run((signal) => service.startImage(quote, signal))
							}
						>
							Generate 1 image · {quote.credits} credits
						</Button>
					)}
					{job && <p role="status">OpenArt · {job.status}</p>}
					{job?.attempted && !job.historyId && !job.mediaId && !busy && (
						<p>
							Submission is unconfirmed. Inspect OpenArt history; no automatic
							retry will run.
						</p>
					)}
					{!hosted && job?.historyId && !job.imageUrl && (
						<Button
							size="sm"
							variant="outline"
							disabled={busy}
							onClick={() => void run((signal) => service.checkImage(signal))}
						>
							Check existing image job
						</Button>
					)}
					{job?.imageUrl && (
						<Image
							unoptimized
							width={640}
							height={360}
							src={job.imageUrl}
							alt={`Generated illustration for ${scene.name ?? "scene"}`}
							className="w-full rounded object-contain"
						/>
					)}
					{!hosted &&
						(job?.imageUrl || job?.mediaId) &&
						!scene.acceptedAssetId && (
							<Button
								size="sm"
								disabled={busy || job?.placement === "placing"}
								onClick={() =>
									void run(async (signal) =>
										service.placeImage(await service.prepareImage(), signal),
									)
								}
							>
								Use image in scene
							</Button>
						)}
					{scene.acceptedAssetId && (
						<p>
							Image placed. Undo restores the placeholder; the image stays in
							Assets.
						</p>
					)}
				</>
			)}
			{(error || historyError) && (
				<p role="alert" className="text-destructive">
					{error || historyError}
				</p>
			)}
		</div>
	);
}
