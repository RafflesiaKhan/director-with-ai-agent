"use client";
import { useEffect, useState } from "react";
import { GEMINI_TTS_MODELS, GEMINI_VOICES } from "@/ai-voice/gemini-tts";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useEditor } from "@/editor/use-editor";
import { activeDraft } from "@/production/project-draft";
import { narrationText } from "@/production/draft";
import type { StoryScene } from "@/production/contract";
import { getEditorTools } from "./editor-tools";

export function SceneSpeechPerformance({
	scene,
	version,
	disabled,
}: {
	scene: StoryScene;
	version: number;
	disabled: boolean;
}) {
	const editor = useEditor();
	const [voice, setVoice] = useState("Kore"),
		[style, setStyle] = useState(
			"Warm, clear storytelling; a relaxed pace with natural breathing room.",
		),
		[script, setScript] = useState("");
	const [model, setModel] = useState<string>(GEMINI_TTS_MODELS[0].id),
		[busy, setBusy] = useState(false),
		[error, setError] = useState("");
	const saved = scene.speechPerformance,
		gemini = saved?.provider === "gemini" ? saved : undefined;
	useEffect(() => {
		const draft = activeDraft(editor.project.getActiveOrNull()?.production);
		setScript(
			gemini?.script ??
				(draft ? narrationText(draft, scene.narrationSegmentIds) : ""),
		);
		setVoice(gemini?.voice ?? "Kore");
		setModel(gemini?.model ?? GEMINI_TTS_MODELS[0].id);
		setStyle(
			gemini?.style ??
				"Warm, clear storytelling; a relaxed pace with natural breathing room.",
		);
	}, [editor, gemini, scene.narrationSegmentIds]);
	const save = async () => {
		setBusy(true);
		setError("");
		try {
			const tools = getEditorTools(editor);
			const result = await tools.dispatch({
				id: crypto.randomUUID(),
				name: "save_scene_speech",
				target: tools.target(),
				args: {
					version,
					sceneId: scene.id,
					performance: { provider: "gemini", model, voice, style, script },
				},
			});
			if (result.error) throw new Error(result.error);
			await editor.save.flush({ throwOnError: true });
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "Could not save speech performance.",
			);
		} finally {
			setBusy(false);
		}
	};
	return (
		<details className="rounded border p-2">
			<summary className="cursor-pointer focus-visible:outline focus-visible:outline-ring">
				Voice actor & delivery
				{gemini
					? ` · ${gemini.voice}`
					: saved
						? ` · ElevenLabs script (${saved.model})`
						: ""}
			</summary>
			<fieldset
				disabled={disabled || busy}
				className="mt-3 flex min-w-0 flex-col gap-2"
			>
				{saved?.provider === "elevenlabs" && (
					<div className="flex flex-col gap-1">
						<p className="text-muted-foreground">
							ElevenLabs performance script (sent when generating with a model
							that reads audio tags). Saving Gemini settings below replaces it.
						</p>
						<p className="whitespace-pre-wrap break-words rounded border p-2">
							{saved.script}
						</p>
					</div>
				)}
				<p className="text-muted-foreground">
					Gemini performance settings. The local voice adapter uses the clean
					narration and its own voice selection.
				</p>
				<Label htmlFor={`speech-model-${scene.id}`}>Model</Label>
				<select
					id={`speech-model-${scene.id}`}
					value={model}
					onChange={(event) => setModel(event.target.value)}
					className="bg-input w-full min-w-0 rounded-md border p-1.5 text-sm"
				>
					{GEMINI_TTS_MODELS.map((item) => (
						<option key={item.id} value={item.id}>
							{item.label}
						</option>
					))}
				</select>
				<Label htmlFor={`speech-actor-${scene.id}`}>Voice actor</Label>
				<select
					id={`speech-actor-${scene.id}`}
					value={voice}
					onChange={(event) => setVoice(event.target.value)}
					className="bg-input w-full min-w-0 rounded-md border p-1.5 text-sm"
				>
					{GEMINI_VOICES.map((item) => (
						<option key={item} value={item}>
							{item}
						</option>
					))}
				</select>
				<Label htmlFor={`speech-style-${scene.id}`}>Delivery style</Label>
				<Textarea
					id={`speech-style-${scene.id}`}
					value={style}
					onChange={(event) => setStyle(event.target.value)}
					maxLength={2000}
					rows={3}
					placeholder="Warm, unhurried narration; soft, low pitch; curious emotion."
				/>
				<Label htmlFor={`speech-script-${scene.id}`}>Performance script</Label>
				<Textarea
					id={`speech-script-${scene.id}`}
					value={script}
					onChange={(event) => setScript(event.target.value)}
					maxLength={6000}
					rows={4}
				/>
				<p className="text-muted-foreground">
					Keep the saved words. Add only &lt;short pause&gt;, &lt;long
					pause&gt;, &lt;sigh&gt; or &lt;laugh&gt;. Delivery style stays
					separate; cue timing is model-directed, not exact milliseconds.
				</p>
				<Button size="sm" variant="outline" onClick={() => void save()}>
					{busy ? "Saving…" : "Save speech performance"}
				</Button>
			</fieldset>
			{disabled && (
				<p className="mt-2 text-muted-foreground">
					An audio result or submission already exists; its performance is
					preserved.
				</p>
			)}
			{error && (
				<p role="alert" className="mt-2 text-destructive">
					{error}
				</p>
			)}
		</details>
	);
}
