"use client";

import {
	MissingProvider,
	useBrowserProviderKey,
	useHostedTrial,
} from "@/settings/feature-availability";
import { isLocalWorkspace } from "@/services/storage/local-workspace";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PanelView } from "@/components/editor/panels/assets/views/base-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
	defaultElevenLabsModel,
	ELEVENLABS_MAX_TEXT,
	ELEVENLABS_SPEED,
	type ElevenLabsOptions,
	elevenLabsRequest,
	narrationTips,
} from "@/elevenlabs/elevenlabs";
import { useAddExtensionMedia } from "@/media/use-add-extension-media";

const selectClass = "bg-input w-full min-w-0 rounded-md border p-1.5 text-sm";

function describeVoice(voice: ElevenLabsOptions["voices"][number]) {
	const { gender, age, accent, use_case } = voice.labels;
	return [gender, age, accent, use_case?.replaceAll("_", " ")]
		.filter(Boolean)
		.join(" · ");
}

export function ElevenLabsView() {
	const addFiles = useAddExtensionMedia();
	const hosted = useHostedTrial();
	const keyReady = useBrowserProviderKey("elevenlabs");
	const [options, setOptions] = useState<ElevenLabsOptions | null>(null);
	const [loadError, setLoadError] = useState("");
	const [modelId, setModelId] = useState("");
	const [voiceId, setVoiceId] = useState("");
	const [search, setSearch] = useState("");
	const [speed, setSpeed] = useState<number>(ELEVENLABS_SPEED.default);
	const [text, setText] = useState("");
	const [generating, setGenerating] = useState(false);
	const [adding, setAdding] = useState(false);
	const [audio, setAudio] = useState<{ file: File; url: string } | null>(null);
	const audioUrl = useRef<string | null>(null);

	useEffect(() => {
		if (!isLocalWorkspace() && !keyReady) return;
		let active = true;
		setLoadError("");
		elevenLabsRequest()
			.then((response) => response.json())
			.then((loaded: ElevenLabsOptions) => {
				if (!active) return;
				setOptions(loaded);
				setModelId(defaultElevenLabsModel(loaded.models));
				setVoiceId(loaded.voices[0]?.id ?? "");
			})
			.catch((cause) => {
				if (active)
					setLoadError(
						cause instanceof Error
							? cause.message
							: "Could not reach ElevenLabs.",
					);
			});
		return () => {
			active = false;
			if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
		};
	}, [keyReady]);

	const model = options?.models.find(({ id }) => id === modelId);
	const voice = options?.voices.find(({ id }) => id === voiceId);
	const query = search.trim().toLowerCase();
	const voices = (options?.voices ?? []).filter(
		(candidate) =>
			candidate.id === voiceId ||
			!query ||
			`${candidate.name} ${candidate.description} ${Object.values(candidate.labels).join(" ")}`
				.toLowerCase()
				.includes(query),
	);
	const limit = Math.min(
		model?.maxChars || ELEVENLABS_MAX_TEXT,
		ELEVENLABS_MAX_TEXT,
	);

	const generate = async () => {
		if (!text.trim() || !voice || !model || generating) return;
		setGenerating(true);
		try {
			const response = await elevenLabsRequest({
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ text, voiceId, modelId, speed }),
			});
			const blob = await response.blob();
			const file = new File(
				[blob],
				`${voice.name.replace(/[^\w-]+/g, "-")}-${Date.now()}.mp3`,
				{ type: "audio/mpeg" },
			);
			if (audioUrl.current) URL.revokeObjectURL(audioUrl.current);
			audioUrl.current = URL.createObjectURL(file);
			setAudio({ file, url: audioUrl.current });
		} catch (cause) {
			toast.error(
				cause instanceof Error
					? cause.message
					: "Could not generate the voiceover.",
			);
		} finally {
			setGenerating(false);
		}
	};

	const add = async () => {
		if (!audio || adding) return;
		setAdding(true);
		try {
			await addFiles([audio.file]);
			toast.success("Voiceover added to the timeline.");
		} catch (cause) {
			toast.error(
				cause instanceof Error ? cause.message : "Could not add the voiceover.",
			);
		} finally {
			setAdding(false);
		}
	};

	return (
		<PanelView title="ElevenLabs" contentClassName="flex flex-col gap-3 pb-3">
			{hosted && !keyReady ? (
				<MissingProvider provider="elevenlabs" />
			) : loadError ? (
				<p className="text-destructive text-sm" role="alert">
					{loadError}
				</p>
			) : !options ? (
				<p className="text-muted-foreground text-sm" role="status">
					Loading voices…
				</p>
			) : (
				<form
					className="flex flex-col gap-2 text-sm"
					onSubmit={(event) => {
						event.preventDefault();
						void generate();
					}}
				>
					<Label htmlFor="elevenlabs-model">Model</Label>
					<select
						id="elevenlabs-model"
						className={selectClass}
						value={modelId}
						onChange={(event) => setModelId(event.target.value)}
					>
						{options.models.map(({ id, name }) => (
							<option key={id} value={id}>
								{name}
							</option>
						))}
					</select>
					{model?.description ? (
						<p className="text-muted-foreground text-xs">{model.description}</p>
					) : null}

					<Label htmlFor="elevenlabs-voice">Voice</Label>
					<Input
						aria-label="Search voices"
						placeholder="Search by name, accent or use…"
						value={search}
						onChange={(event) => setSearch(event.target.value)}
					/>
					<select
						id="elevenlabs-voice"
						className={selectClass}
						value={voiceId}
						onChange={(event) => setVoiceId(event.target.value)}
					>
						{voices.map((candidate) => (
							<option key={candidate.id} value={candidate.id}>
								{candidate.name}
							</option>
						))}
					</select>
					{voice ? (
						<p className="text-muted-foreground text-xs">
							{[describeVoice(voice), voice.description]
								.filter(Boolean)
								.join(". ")}
						</p>
					) : null}
					{voice?.previewUrl ? (
						// biome-ignore lint/a11y/useMediaCaption: voice sample without speech content to caption
						<audio
							key={voice.id}
							aria-label={`Sample of ${voice.name}`}
							className="w-full"
							controls
							preload="none"
							src={voice.previewUrl}
						/>
					) : null}

					<Label htmlFor="elevenlabs-speed">Speed · {speed.toFixed(2)}×</Label>
					<input
						id="elevenlabs-speed"
						type="range"
						min={ELEVENLABS_SPEED.min}
						max={ELEVENLABS_SPEED.max}
						step={0.05}
						value={speed}
						onChange={(event) => setSpeed(Number(event.target.value))}
					/>

					<Label htmlFor="elevenlabs-text">Script</Label>
					<Textarea
						id="elevenlabs-text"
						rows={6}
						maxLength={limit}
						value={text}
						placeholder="Write the narration…"
						onChange={(event) => setText(event.target.value)}
					/>
					<p className="text-muted-foreground text-xs">
						{text.length.toLocaleString()} / {limit.toLocaleString()} characters
						· billed per character to your ElevenLabs account
					</p>
					<details>
						<summary className="text-muted-foreground cursor-pointer text-xs">
							Writing tips for {model?.name ?? "this model"}
						</summary>
						<ul className="text-muted-foreground mt-1 list-disc pl-4 text-xs">
							{narrationTips(modelId).map((tip) => (
								<li key={tip}>{tip}</li>
							))}
						</ul>
					</details>

					<Button
						type="submit"
						disabled={!text.trim() || !voice || !model || generating}
					>
						{generating ? "Generating…" : "Generate voiceover"}
					</Button>
					{audio ? (
						<>
							{/* biome-ignore lint/a11y/useMediaCaption: the script above is the text of this audio */}
							<audio
								aria-label="Generated voiceover"
								className="w-full"
								controls
								src={audio.url}
							/>
							<div className="grid grid-cols-2 gap-2">
								<Button
									type="button"
									variant="outline"
									disabled={adding}
									onClick={() => void add()}
								>
									{adding ? "Adding…" : "Add to timeline"}
								</Button>
								<Button type="button" variant="outline" asChild>
									<a href={audio.url} download={audio.file.name}>
										Download
									</a>
								</Button>
							</div>
						</>
					) : null}
				</form>
			)}
		</PanelView>
	);
}
