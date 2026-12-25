"use client";

import { BatchGeneration } from "./batch-generation";
import { Button } from "@/components/ui/button";
import { SceneVoiceover } from "./scene-voiceover";
import { SceneIllustration } from "./scene-illustration";
import { WordTimings } from "./word-timings";
import { ShotList } from "./shot-list";
import { ShotImages } from "./shot-images";
import { useEditor } from "@/editor/use-editor";
import { activeDraft } from "@/production/project-draft";

export function DraftReview({
	onRequest,
}: {
	onRequest?: (message: string) => void;
}) {
	const production = useEditor(
		(core) => core.project.getActiveOrNull()?.production,
	);
	const draft = activeDraft(production);
	if (!draft)
		return (
			<div className="flex flex-col gap-3 p-2 text-sm">
				<p className="font-medium">Start with a conversation</p>
				<p className="text-muted-foreground">
					Tell Director your idea. Your saved story, narration and scene
					directions will appear here as you work.
				</p>
				<Button
					variant="outline"
					size="sm"
					onClick={() => onRequest?.("Help me plan a new video.")}
				>
					Discuss a video idea
				</Button>
			</div>
		);
	const seconds = draft.scenes.reduce(
		(total, scene) => total + scene.estimatedSeconds,
		0,
	);
	return (
		<section aria-label="Saved production draft" className="min-w-0 p-2">
			<h2 className="text-sm font-medium">
				v{draft.version} · {draft.scenes.length} scenes
			</h2>
			<BatchGeneration key={draft.version} draft={draft} />
			<WordTimings draft={draft} />
			<ShotImages draft={draft} />
			<div className="mt-3 flex flex-col gap-3 text-sm">
				<p className="font-medium break-words">{draft.brief.topic}</p>
				<p className="text-muted-foreground text-xs">
					{seconds.toFixed(1)}s estimated · Target {draft.brief.targetSeconds}s
					· {draft.brief.ratio} · {draft.brief.language}
				</p>
				{draft.arc && (
					<p className="whitespace-pre-wrap break-words">{draft.arc}</p>
				)}
				{draft.scenes.map((scene, index) => (
					<details key={scene.id} className="rounded-md border p-2">
						<summary className="cursor-pointer text-sm focus-visible:outline focus-visible:outline-ring">
							<span className="font-medium break-words">
								{index + 1}. {scene.name ?? "Scene"}
							</span>
							<span className="text-muted-foreground mt-1 block text-xs">
								{scene.estimatedSeconds}s estimated ·{" "}
								{scene.acceptedAssetId
									? "Image placed"
									: scene.elementId
										? "Awaiting media"
										: "Not placed"}
								{scene.voiceover
									? ` · Voiceover ${scene.voiceover.seconds.toFixed(2)}s`
									: ""}
							</span>
						</summary>
						<div className="mt-3 flex flex-col gap-2">
							<p className="text-muted-foreground text-xs">
								{scene.media} ·{" "}
								{scene.elementId ? "Linked to timeline" : "Not placed"}
							</p>
							<div>
								<p className="text-muted-foreground text-xs">
									Spoken narration / dialogue
								</p>
								{scene.narrationSegmentIds.map((id) => {
									const segment = draft.narration.find(
										(item) => item.id === id,
									);
									return segment ? (
										<p key={id} className="whitespace-pre-wrap break-words">
											{segment.speaker}: {segment.text || "No speech"}
										</p>
									) : null;
								})}
							</div>
							<div>
								<p className="text-muted-foreground text-xs">
									Visual direction
								</p>
								<p className="whitespace-pre-wrap break-words">
									{scene.visual}
								</p>
							</div>
							{scene.setting && (
								<p className="break-words">Setting: {scene.setting}</p>
							)}
							{scene.characters.length > 0 && (
								<p className="break-words">
									Characters: {scene.characters.join(", ")}
								</p>
							)}
							{scene.motion && (
								<p className="break-words">Motion: {scene.motion}</p>
							)}
							<ShotList scene={scene} version={draft.version} />
							<SceneVoiceover scene={scene} version={draft.version} />
							<SceneIllustration
								scene={scene}
								version={draft.version}
								ratio={draft.brief.ratio}
								onPrepare={
									onRequest
										? () =>
												onRequest(
													`Prepare and save a Nano Banana Pro illustration prompt for scene ${scene.id} in draft v${draft.version}. Read series references and preserve character continuity. Do not generate or place media yet.`,
												)
										: undefined
								}
							/>
						</div>
					</details>
				))}
				{draft.notes && (
					<p className="text-muted-foreground whitespace-pre-wrap break-words">
						Draft notes: {draft.notes}
					</p>
				)}
				<p className="text-muted-foreground text-xs">
					Review here, then ask Director to revise the story or create its
					scenes. Placement adds blank clips; speech and visuals are generated
					separately.
				</p>
			</div>
		</section>
	);
}
