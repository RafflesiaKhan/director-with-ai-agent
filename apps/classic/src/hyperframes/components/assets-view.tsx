"use client";

import { HostedNotice, useHostedTrial } from "@/settings/feature-availability";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
	directorModelPrice,
	directorModels,
	directorProviders,
} from "@/director/models";
import {
	defaultElevenLabsModel,
	ELEVENLABS_SPEED,
	type ElevenLabsOptions,
	elevenLabsRequest,
} from "@/elevenlabs/elevenlabs";
import {
	MAX_PROMPT_CHARS,
	OPTIONAL_SKILLS,
	type OptionalSkill,
	VIDEO_LENGTHS,
} from "@/hyperframes/options";
import {
	HyperframesStyleSelect,
	type StyleRef,
} from "@/style-library/components/hyperframes-style-select";
import {
	generateHyperframesVideo,
	type HyperframesProject,
	listHyperframesProjects,
	useImportHyperframesProject,
} from "@/hyperframes/use-import-hyperframes-project";
import { tokenCostUsd } from "@/usage/usage";

// Kimi's legacy K2 models are not served by its Anthropic-format endpoint.
const models = directorModels.filter(
	({ provider, id }) => provider !== "kimi" || id.startsWith("kimi-k3"),
);
const toolLabels: Record<string, string> = {
	read_skill: "Read skill",
	list_files: "Listed files",
	read_file: "Read",
	write_file: "Wrote",
	check: "Checked the project",
	render: "Rendered the video",
	generate_narration: "Narrated frame",
	provider_wait: "Provider busy:",
	reply_cut_off: "Reply cut off,",
};

interface Turn {
	id: number;
	prompt: string;
	model: (typeof models)[number];
	status: "running" | "done" | "failed";
	activity: string[];
	reply: string;
	tokens: {
		input: number;
		output: number;
		cacheRead: number;
		cacheWrite: number;
	};
	narrationCharacters: number;
	project?: string;
}

const selectClass = "bg-input w-full min-w-0 rounded-md border p-1.5 text-sm";

export function HyperframesView() {
	if (useHostedTrial())
		return (
			<div className="p-3">
				<HostedNotice feature="HyperFrames rendering" />
			</div>
		);
	return <LocalHyperframesView />;
}

function LocalHyperframesView() {
	const [turns, setTurns] = useState<Turn[]>([]);
	const [prompt, setPrompt] = useState("");
	const [model, setModel] = useState(models[0]);
	const [seconds, setSeconds] = useState<number | null>(10);
	const [projects, setProjects] = useState<HyperframesProject[]>([]);
	const [adding, setAdding] = useState<string | null>(null);
	const [skills, setSkills] = useState<OptionalSkill[]>(
		OPTIONAL_SKILLS.map(({ id }) => id),
	);
	const [voices, setVoices] = useState<ElevenLabsOptions | null>(null);
	const [voiceError, setVoiceError] = useState("");
	const [voiceId, setVoiceId] = useState("");
	const [voiceModel, setVoiceModel] = useState("");
	const [style, setStyle] = useState<StyleRef | null>(null);
	const run = useRef<AbortController | null>(null);
	const end = useRef<HTMLDivElement | null>(null);
	const importProject = useImportHyperframesProject();
	const running = turns.at(-1)?.status === "running";
	const voiceSample = voices?.voices.find(
		(voice) => voice.id === voiceId && voice.previewUrl,
	);

	const refresh = useCallback(async () => {
		try {
			setProjects(await listHyperframesProjects());
		} catch {
			setProjects([]);
		}
	}, []);

	useEffect(() => {
		void refresh();
		return () => run.current?.abort();
	}, [refresh]);

	useEffect(() => {
		let active = true;
		elevenLabsRequest()
			.then((response) => response.json())
			.then((loaded: ElevenLabsOptions) => {
				if (!active) return;
				setVoices(loaded);
				setVoiceModel(defaultElevenLabsModel(loaded.models));
			})
			.catch((cause) => {
				if (active)
					setVoiceError(
						cause instanceof Error ? cause.message : "ElevenLabs unavailable.",
					);
			});
		return () => {
			active = false;
		};
	}, []);

	const add = async (name: string) => {
		if (adding) return;
		setAdding(name);
		try {
			const { clips } = await importProject(name);
			toast.success(
				`Added ${clips} ${clips === 1 ? "clip" : "clips"} to the timeline.`,
			);
		} catch (cause) {
			toast.error(
				cause instanceof Error
					? cause.message
					: "Could not import the HyperFrames project.",
			);
		} finally {
			setAdding(null);
		}
	};

	const send = async () => {
		const text = prompt.trim();
		if (!text || running) return;
		const id = Date.now();
		const update = (change: (turn: Turn) => Turn) =>
			setTurns((all) =>
				all.map((turn) => (turn.id === id ? change(turn) : turn)),
			);
		setTurns((all) => [
			...all,
			{
				id,
				prompt: text,
				model,
				status: "running",
				activity: [],
				reply: "",
				tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
				narrationCharacters: 0,
			},
		]);
		setPrompt("");
		const controller = new AbortController();
		run.current = controller;
		let finished: string | undefined;
		let failure = "";
		try {
			await generateHyperframesVideo(
				{
					prompt: text,
					provider: model.provider,
					model: model.id,
					seconds,
					skills,
					voice: voiceId
						? {
								voiceId,
								modelId: voiceModel,
								speed: ELEVENLABS_SPEED.default,
							}
						: null,
					style,
				},
				controller.signal,
				(event) => {
					if (event.type === "status")
						update((turn) => ({
							...turn,
							activity: [...turn.activity, event.text],
						}));
					else if (event.type === "tool")
						update((turn) => ({
							...turn,
							activity: [
								...turn.activity,
								`${toolLabels[event.name] ?? event.name}${event.detail ? ` ${event.detail}` : ""}${event.ok ? "" : " (failed, retrying)"}`,
							],
						}));
					else if (event.type === "usage")
						update((turn) => ({
							...turn,
							tokens: {
								input: event.input,
								output: event.output,
								cacheRead: event.cacheRead,
								cacheWrite: event.cacheWrite,
							},
						}));
					else if (event.type === "narration")
						update((turn) => ({
							...turn,
							narrationCharacters: event.characters,
						}));
					else if (event.type === "text")
						update((turn) => ({ ...turn, reply: event.text }));
					else if (event.type === "done") finished = event.project;
					else failure = event.message;
				},
			);
		} catch (cause) {
			failure = controller.signal.aborted
				? "Stopped. Files written so far are kept."
				: cause instanceof Error
					? cause.message
					: "HyperFrames generation failed.";
		}
		run.current = null;
		if (!finished) {
			update((turn) => ({
				...turn,
				status: "failed",
				reply: failure || "The run ended without a video.",
			}));
			return;
		}
		const project = finished;
		update((turn) => ({ ...turn, status: "done", project }));
		void refresh();
		await add(project);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: scroll when the conversation changes
	useEffect(() => {
		end.current?.scrollIntoView({ block: "end" });
	}, [turns]);

	return (
		<section
			aria-label="HyperFrames"
			className="relative flex h-full min-h-0 flex-col overflow-hidden text-sm"
		>
			<div className="scrollbar-thin relative z-0 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto bg-background p-3">
				{turns.map((turn) => (
					<article key={turn.id} className="flex flex-col gap-2">
						<p className="bg-accent self-end rounded-md px-2 py-1.5 whitespace-pre-wrap">
							{turn.prompt}
						</p>
						<div className="flex flex-col gap-1.5 rounded-md border p-2">
							<p className="font-medium" role="status">
								{turn.status === "running"
									? `Working… ${turn.activity.at(-1) ?? ""}`
									: turn.status === "done"
										? "Video ready"
										: "Not finished"}
							</p>
							{turn.reply ? (
								<p className="whitespace-pre-wrap">{turn.reply}</p>
							) : null}
							{turn.activity.length ? (
								<details>
									<summary className="text-muted-foreground cursor-pointer text-xs">
										Activity · {turn.activity.length} steps ·{" "}
										{(turn.tokens.input + turn.tokens.output).toLocaleString()}{" "}
										tokens · about $
										{tokenCostUsd(turn.model, turn.tokens).toFixed(3)} on{" "}
										{turn.model.label}
										{turn.narrationCharacters
											? ` · ${turn.narrationCharacters.toLocaleString()} ElevenLabs characters`
											: ""}
									</summary>
									<ol className="text-muted-foreground mt-1 list-decimal pl-5 text-xs">
										{turn.activity.map((line, index) => (
											// biome-ignore lint/suspicious/noArrayIndexKey: append-only log
											<li key={index} className="break-all">
												{line}
											</li>
										))}
									</ol>
								</details>
							) : null}
							{turn.project ? (
								<Button
									size="sm"
									variant="outline"
									className="self-start"
									disabled={adding !== null}
									onClick={() => turn.project && void add(turn.project)}
								>
									{adding === turn.project
										? "Adding…"
										: "Add to timeline again"}
								</Button>
							) : null}
						</div>
					</article>
				))}
				{projects.length ? (
					<details className="mt-auto">
						<summary className="text-muted-foreground cursor-pointer text-xs">
							Saved HyperFrames projects · {projects.length}
						</summary>
						<ul className="mt-2 flex flex-col gap-2">
							{projects.map(({ name, render }) => (
								<li
									key={name}
									className="flex flex-col gap-2 rounded-md border p-2"
								>
									<p className="font-medium break-all">{name}</p>
									<Button
										size="sm"
										variant="outline"
										className="self-start"
										disabled={!render || adding !== null}
										onClick={() => void add(name)}
									>
										{!render
											? "Not rendered yet"
											: adding === name
												? "Adding…"
												: "Add to timeline"}
									</Button>
								</li>
							))}
						</ul>
					</details>
				) : null}
				<div ref={end} />
			</div>
			<form
				className="relative z-10 flex shrink-0 flex-col gap-2 border-t bg-background p-3"
				onSubmit={(event) => {
					event.preventDefault();
					void send();
				}}
			>
				<Label htmlFor="hyperframes-prompt" className="sr-only">
					Describe the video
				</Label>
				<Textarea
					id="hyperframes-prompt"
					rows={3}
					maxLength={MAX_PROMPT_CHARS}
					disabled={running}
					value={prompt}
					placeholder="Describe the video…"
					onChange={(event) => setPrompt(event.target.value)}
					onKeyDown={(event) => {
						if (
							event.key === "Enter" &&
							!event.shiftKey &&
							!event.nativeEvent.isComposing
						) {
							event.preventDefault();
							void send();
						}
					}}
				/>
				<div className="grid grid-cols-2 gap-2">
					<div className="flex min-w-0 flex-col gap-1">
						<Label htmlFor="hyperframes-provider">Provider</Label>
						<select
							id="hyperframes-provider"
							className={selectClass}
							disabled={running}
							value={model.provider}
							onChange={(event) =>
								setModel(
									models.find(
										({ provider }) => provider === event.target.value,
									) ?? models[0],
								)
							}
						>
							{[...new Set(models.map(({ provider }) => provider))].map(
								(id) => (
									<option key={id} value={id}>
										{directorProviders[id].label}
									</option>
								),
							)}
						</select>
					</div>
					<div className="flex min-w-0 flex-col gap-1">
						<Label htmlFor="hyperframes-length">
							{voiceId && seconds !== null ? "Target length" : "Length"}
						</Label>
						<select
							id="hyperframes-length"
							className={selectClass}
							disabled={running}
							value={seconds ?? "script"}
							onChange={(event) =>
								setSeconds(
									event.target.value === "script"
										? null
										: Number(event.target.value),
								)
							}
						>
							<option value="script">As per script</option>
							{VIDEO_LENGTHS.map((value) => (
								<option key={value} value={value}>
									{value} seconds
								</option>
							))}
						</select>
					</div>
				</div>
				<Label htmlFor="hyperframes-model" className="sr-only">
					Model
				</Label>
				<select
					id="hyperframes-model"
					className={selectClass}
					disabled={running}
					value={model.id}
					onChange={(event) =>
						setModel(
							models.find(({ id }) => id === event.target.value) ?? models[0],
						)
					}
				>
					{models
						.filter(({ provider }) => provider === model.provider)
						.map((option) => (
							<option key={option.id} value={option.id}>
								{option.label} · {directorModelPrice(option)}
							</option>
						))}
				</select>
				<HyperframesStyleSelect
					value={style}
					onChange={setStyle}
					disabled={running}
					className={selectClass}
				/>
				<Label htmlFor="hyperframes-voice">Narration voice</Label>
				<select
					id="hyperframes-voice"
					className={selectClass}
					disabled={running || !voices}
					value={voiceId}
					onChange={(event) => setVoiceId(event.target.value)}
				>
					<option value="">No narration (silent)</option>
					{voices?.voices.map((voice) => (
						<option key={voice.id} value={voice.id}>
							{voice.name}
						</option>
					))}
				</select>
				{voiceError ? (
					<p className="text-muted-foreground text-xs">
						Narration is unavailable: {voiceError}
					</p>
				) : null}
				{voiceSample ? (
					// biome-ignore lint/a11y/useMediaCaption: voice sample without speech content to caption
					<audio
						key={voiceSample.id}
						aria-label={`Sample of ${voiceSample.name}`}
						className="w-full"
						controls
						preload="none"
						src={voiceSample.previewUrl ?? undefined}
					/>
				) : null}
				{voiceId && voices ? (
					<>
						<Label htmlFor="hyperframes-voice-model" className="sr-only">
							Voice model
						</Label>
						<select
							id="hyperframes-voice-model"
							className={selectClass}
							disabled={running}
							value={voiceModel}
							onChange={(event) => setVoiceModel(event.target.value)}
						>
							{voices.models.map(({ id, name }) => (
								<option key={id} value={id}>
									{name}
								</option>
							))}
						</select>
					</>
				) : null}
				<fieldset className="flex flex-col gap-1" disabled={running}>
					<legend className="mb-1 text-sm font-medium">Skills</legend>
					{OPTIONAL_SKILLS.map(({ id, label }) => (
						<label key={id} className="flex items-center gap-2 text-sm">
							<input
								type="checkbox"
								aria-label={label}
								checked={skills.includes(id)}
								onChange={(event) =>
									setSkills((current) =>
										event.target.checked
											? [...current, id]
											: current.filter((skill) => skill !== id),
									)
								}
							/>
							{label}
						</label>
					))}
				</fieldset>
				{running ? (
					<Button
						type="button"
						variant="destructive"
						onClick={() => run.current?.abort()}
					>
						Stop
					</Button>
				) : (
					<Button type="submit" disabled={!prompt.trim()}>
						Generate video
					</Button>
				)}
				<p className="text-muted-foreground text-xs">
					Sending shares your prompt with{" "}
					{directorProviders[model.provider].label}
					{voiceId ? " and the narration with ElevenLabs" : ""}, billed to your
					API keys. Prices are USD per 1M input / output tokens.
				</p>
			</form>
		</section>
	);
}
