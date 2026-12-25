"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { getEditorTools } from "./editor-tools";
import { withGenerationLock } from "./generation-state";
import type { VoiceoverFitReview } from "./voiceover-fit";

export function SceneVoiceoverFit({
	sceneId,
	version,
	disabled,
	available,
}: {
	sceneId: string;
	version: number;
	disabled: boolean;
	available: boolean;
}) {
	const editor = useEditor();
	const revision = useEditor((core) => getEditorTools(core).target().revision);
	const [review, setReview] = useState<VoiceoverFitReview>(),
		[busy, setBusy] = useState(false),
		[error, setError] = useState("");
	const running = useRef(false);
	const run = async (apply: boolean) => {
		if (running.current) return;
		running.current = true;
		setBusy(true);
		setError("");
		if (!apply) setReview(undefined);
		try {
			const tools = getEditorTools(editor),
				projectId = tools.target().projectId;
			await withGenerationLock(projectId, async () => {
				if (!apply) {
					setReview(await tools.reviewVoiceoverFit({ sceneId, version }));
					return;
				}
				if (!review) throw new Error("Review the timing before applying.");
				const receipt = await tools.dispatch({
					id: review.id,
					name: "apply_scene_voiceover_fit",
					args: { reviewId: review.id },
					target: review.target,
				});
				if (receipt.error) throw new Error(receipt.error);
				try {
					await editor.save.flush({ throwOnError: true });
				} catch {
					throw new Error(
						"The timing edit ran, but its save could not be confirmed. Inspect the timeline before reloading or retrying.",
					);
				}
				setReview(undefined);
			});
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Timing review failed.",
			);
			if (apply) setReview(undefined);
		} finally {
			running.current = false;
			setBusy(false);
		}
	};
	const stale = review && review.target.revision !== revision;
	if (!available && !busy && !error) return null;
	return (
		<section
			aria-label="Fit scene to narration"
			className="flex flex-col gap-2 rounded border p-2"
		>
			{available && (
				<Button
					size="sm"
					variant="outline"
					disabled={disabled || busy}
					onClick={() => void run(false)}
				>
					Review fit to narration
				</Button>
			)}
			{review && (
				<>
					<p className="font-medium">
						{review.sceneName}: {review.beforeSeconds.toFixed(2)}s →{" "}
						{review.afterSeconds.toFixed(2)}s
					</p>
					<p>
						Use the existing {review.audioSeconds.toFixed(2)}s voiceover at
						scene start. Extend the visual by {review.shiftSeconds.toFixed(2)}s;
						keep all spoken audio.
					</p>
					<p>
						{review.shifts.length} following clips will move later by{" "}
						{review.shiftSeconds.toFixed(2)}s:
					</p>
					<ul className="max-h-36 overflow-y-auto space-y-1 pl-4 list-disc">
						{review.shifts.map((clip) => (
							<li key={clip.id} className="break-words">
								{clip.name}: {clip.fromSeconds.toFixed(2)}s →{" "}
								{clip.toSeconds.toFixed(2)}s
							</li>
						))}
					</ul>
					<p>
						No new generation. Draft estimates and timeline markers stay
						unchanged. One undo restores timing and placement.
					</p>
					{stale && (
						<p role="status">
							The editor changed. Review again before applying.
						</p>
					)}
					<Button
						size="sm"
						disabled={disabled || busy || Boolean(stale)}
						onClick={() => void run(true)}
					>
						Apply reviewed timing and place voiceover
					</Button>
					<Button
						size="sm"
						variant="outline"
						disabled={busy}
						onClick={() => setReview(undefined)}
					>
						Cancel timing review
					</Button>
				</>
			)}
			{error && (
				<p role="alert" className="text-destructive">
					{error}
				</p>
			)}
		</section>
	);
}
