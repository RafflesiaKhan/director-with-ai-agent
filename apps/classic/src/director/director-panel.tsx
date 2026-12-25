"use client";

import {
	MissingProvider,
	useHostedTrial,
	useBrowserProviderKey,
} from "@/settings/feature-availability";

import { journalStorage } from "@/services/storage/local-workspace";

import { useEffect, useRef, useState } from "react";
import {
	createTaskStore,
	runJournaledTool,
	taskNotice,
	taskActivity,
	taskHistory,
	type DirectorTask,
	type TaskStore,
} from "./task-store";
import { ArrowUp02Icon, StopIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { handleComposerKeyDown } from "./composer";
import { isEditorReadTool } from "./editor-tool-contract";
import { editorToolActivity } from "./editor-tool-contract";
import { getEditorTools } from "./editor-tools";
import { requestDirectorTurn } from "./client-bridge";
import { DirectorBudgetBanner } from "@/usage/budget-warnings";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import { useEditor } from "@/editor/use-editor";
import {
	directorBrandSchema,
	directorReplySchema,
	type DirectorBrand,
} from "./contract";
import {
	directorModelPrice,
	directorModels,
	directorProviders,
	DIRECTOR_MODEL_STORAGE_KEY,
	type DirectorProvider,
} from "./models";
import { useAssetsPanelStore } from "@/components/editor/panels/assets/assets-panel-store";
import { OpenArtConnector } from "./openart-connector";
import { readDirectorProject, sceneTracks } from "./project-context";
import { EditPlanPanel } from "@/editing/edit-plan-panel";
import { activeDraft } from "@/production/project-draft";

// DeepSeek drives only HyperFrames runs: the Director needs structured
// replies its Anthropic-format endpoint does not offer.
type ChatModel = (typeof directorModels)[number] & {
	provider: Exclude<DirectorProvider, "deepseek">;
};
const chatModels = directorModels.filter(
	(model): model is ChatModel => model.provider !== "deepseek",
);

type Brand = DirectorBrand & { id: string };

const modelStorageKey = DIRECTOR_MODEL_STORAGE_KEY;
const brandStorageKey = "opencut-director-brands";
const emptyBrand = { channel: "", series: "", notes: "" };
const brandSchema = directorBrandSchema.extend({
	id: directorBrandSchema.shape.channel.min(1),
});

function readBrands(): Brand[] {
	try {
		const data: unknown = JSON.parse(
			localStorage.getItem(brandStorageKey) ?? "[]",
		);
		return Array.isArray(data)
			? data
					.flatMap((item) => {
						const parsed = brandSchema.safeParse(item);
						return parsed.success ? [parsed.data] : [];
					})
					.slice(0, 30)
			: [];
	} catch {
		return [];
	}
}

function timeLabel(seconds: number) {
	const tenths = Math.round(seconds * 10);
	const minute = Math.floor(tenths / 600);
	const second = ((tenths % 600) / 10).toFixed(1).padStart(4, "0");
	return `${minute}:${second}`;
}

export function DirectorPanel({
	projectId,
	onClose,
	composerRequest,
	role = "director",
	onBusyChange,
	blockedBy,
}: {
	projectId: string;
	onClose: () => void;
	composerRequest?: { id: number; projectId: string; message: string };
	role?: "director" | "editor";
	/** Called when this panel's task starts and ends; only one assistant runs at a time. */
	onBusyChange?: (busy: boolean) => void;
	/** The other assistant, while it has a task running. */
	blockedBy?: "director" | "editor" | null;
}) {
	const editor = useEditor();
	const isEditor = role === "editor";
	const assistant = isEditor ? "Editor" : "Director";
	// Both roles can be mounted at once, so element ids carry the role.
	const domId = (name: string) => `${role}-${name}`;
	const editDraft = useEditor((core) => {
		if (!isEditor) return undefined;
		try {
			return activeDraft(core.project.getActiveOrNull()?.production);
		} catch {
			// A damaged production shows the empty plan instead of breaking the editor page.
			return undefined;
		}
	});
	const projectName = useEditor(
		(core) => core.project.getActiveOrNull()?.metadata.name ?? "",
	);
	const selectionCount = useEditor(
		(core) => core.selection.getSelectedElements().length,
	);
	const [brands, setBrands] = useState<Brand[]>([]);
	const [activeId, setActiveId] = useState("");
	const [draft, setDraft] = useState<DirectorBrand>(emptyBrand);
	const [model, setModel] = useState<ChatModel>(chatModels[0]);
	const provider = directorProviders[model.provider];
	const hosted = useHostedTrial();
	const keyReady = useBrowserProviderKey(model.provider);
	const missingKey = hosted && !keyReady;
	const [question, setQuestion] = useState("");
	const [turns, setTurns] = useState<DirectorTask[]>([]);
	const [sending, setSending] = useState(false);
	const [activity, setActivity] = useState("Working…");
	const [error, setError] = useState("");
	const pending = useRef<AbortController | null>(null);
	const journal = useRef<TaskStore | null>(null);
	const activeTask = useRef<{
		id: string;
		store: TaskStore;
		controller: AbortController;
	} | null>(null);
	const threadEnd = useRef<HTMLDivElement>(null);
	const composer = useRef<HTMLTextAreaElement>(null);
	const projectBrandKey = `opencut-director-brand:${projectId}`;
	const activeBrand = brands.find(({ id }) => id === activeId);

	useEffect(() => {
		if (composerRequest?.projectId !== projectId) return;
		setQuestion(composerRequest.message);
		composer.current?.focus();
	}, [composerRequest, projectId]);

	useEffect(() => {
		try {
			const savedModel = localStorage.getItem(modelStorageKey);
			setModel(chatModels.find(({ id }) => id === savedModel) ?? chatModels[0]);
			const saved = readBrands();
			const selected = saved.find(
				({ id }) => id === localStorage.getItem(projectBrandKey),
			);
			setBrands(saved);
			setActiveId(selected?.id ?? "");
			setDraft(selected ?? emptyBrand);
		} catch {
			// Browser storage may be unavailable. A project can still ask questions without saved notes.
		}
	}, [projectBrandKey]);

	useEffect(() => {
		const store = createTaskStore(journalStorage(), projectId, role);
		let disposed = false;
		setSending(false);
		setError("");
		setTurns([]);
		journal.current = null;
		const refresh = async () => {
			try {
				const tasks = await store.list();
				if (!disposed) {
					setTurns(tasks);
					journal.current = store;
				}
			} catch {
				if (!disposed) {
					journal.current = null;
					setError(
						`${role === "editor" ? "Editor" : "Director"} could not read workspace task history. Existing records were left unchanged.`,
					);
				}
			}
		};
		void refresh();
		const interrupt = () => {
			const current = activeTask.current;
			if (current?.store === store) {
				current.controller.abort();
				activeTask.current = null;
				if (pending.current === current.controller) pending.current = null;
				setSending(false);
				void store
					.finish(current.id, "interrupted")
					.then(refresh)
					.catch(() => {});
			}
		};
		window.addEventListener("pagehide", interrupt);
		window.addEventListener("focus", refresh);
		window.addEventListener("storage", refresh);
		return () => {
			disposed = true;
			interrupt();
			window.removeEventListener("pagehide", interrupt);
			window.removeEventListener("focus", refresh);
			window.removeEventListener("storage", refresh);
			if (journal.current === store) journal.current = null;
		};
	}, [projectId, role]);

	useEffect(() => {
		if (turns.length || sending)
			threadEnd.current?.scrollIntoView({ block: "nearest" });
	}, [turns, sending]);

	useEffect(() => {
		if (!sending) composer.current?.focus();
	}, [sending]);

	// Every way a task ends (finish, error, Stop, interrupt, unmount) clears `sending`.
	useEffect(() => {
		onBusyChange?.(sending);
		return () => onBusyChange?.(false);
	}, [sending, onBusyChange]);

	const chooseModel = (choice: ChatModel | undefined) => {
		if (!choice) return;
		setModel(choice);
		setError("");
		try {
			localStorage.setItem(modelStorageKey, choice.id);
		} catch {
			// The selected model is still usable for the current session.
		}
	};

	const selectBrand = (id: string) => {
		try {
			localStorage.setItem(projectBrandKey, id);
			setActiveId(id);
			setDraft(brands.find((brand) => brand.id === id) ?? emptyBrand);
			setError("");
		} catch {
			toast.error("Could not save the project’s Brand Kit selection.");
		}
	};

	const saveBrand = () => {
		const parsed = directorBrandSchema.safeParse(draft);
		if (!parsed.success || !parsed.data.channel || !parsed.data.series) {
			toast.error("Enter a channel and series name for the Brand Kit notes.");
			return;
		}
		try {
			const id = activeId || crypto.randomUUID();
			const otherBrands = readBrands().filter((brand) => brand.id !== id);
			if (otherBrands.length >= 30) {
				toast.error("This version can save up to 30 sets of Brand Kit notes.");
				return;
			}
			const brand = { id, ...parsed.data };
			const next = [...otherBrands, brand];
			localStorage.setItem(brandStorageKey, JSON.stringify(next));
			localStorage.setItem(projectBrandKey, id);
			setBrands(next);
			setActiveId(id);
			setDraft(parsed.data);
			setError("");
			toast.success("Brand Kit notes saved for this series.");
		} catch {
			toast.error("Could not save Brand Kit notes in this browser.");
		}
	};

	const stop = async () => {
		const current = activeTask.current;
		if (!current) return;
		current.controller.abort();
		activeTask.current = null;
		pending.current = null;
		setSending(false);
		try {
			await current.store.finish(current.id, "stopped");
			if (journal.current === current.store)
				setTurns(await current.store.list());
		} catch {
			setError(
				"The task was stopped, but its final history could not be saved. Inspect the timeline before retrying.",
			);
		}
	};

	const send = async (event: React.FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const text = question.trim();
		if (!text || pending.current || blockedBy || missingKey) return;
		const project = readDirectorProject(editor),
			scene = editor.scenes.getActiveSceneOrNull(),
			store = journal.current;
		if (!project || !scene) return;
		if (!store || store.projectId !== projectId) {
			setError(
				`${assistant} task history is unavailable. Check browser storage before continuing.`,
			);
			return;
		}
		let task: DirectorTask;
		const controller = new AbortController();
		pending.current = controller;
		try {
			task = await store.start({
				question: text,
				sceneId: scene.id,
				model: model.label,
				provider: model.provider,
				modelId: model.id,
			});
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Could not save the task.",
			);
			if (pending.current === controller) pending.current = null;
			return;
		}
		if (
			journal.current !== store ||
			editor.project.getActiveOrNull()?.metadata.id !== projectId
		) {
			controller.abort();
			if (pending.current === controller) pending.current = null;
			await store.finish(task.id, "interrupted");
			return;
		}
		activeTask.current = { id: task.id, store, controller };
		const refresh = async () => {
			if (journal.current === store) {
				try {
					const tasks = await store.list();
					if (journal.current === store) setTurns(tasks);
				} catch {
					setError(
						"Could not refresh task history. Existing records were left unchanged.",
					);
				}
			}
		};
		setSending(true);
		setActivity("Working…");
		setError("");
		setQuestion("");
		await refresh();
		try {
			const tools = getEditorTools(editor);
			tools.beginTurn();
			const bridge =
				model.provider === "openai" || model.provider === "anthropic"
					? tools.target()
					: undefined;
			const data = await requestDirectorTurn(
				{
					question: text,
					role,
					projectId,
					bridge,
					provider: model.provider,
					model: model.id,
					history: taskHistory(turns),
					brand: (!isEditor && activeBrand) || emptyBrand,
					project,
				},
				controller.signal,
				async (call, signal) => {
					try {
						return await runJournaledTool(
							store,
							task.id,
							call,
							signal,
							async (invocation, toolSignal) => {
								const receipt = await tools.dispatch(invocation, toolSignal);
								if (!receipt.error && !isEditorReadTool(invocation.name)) {
									try {
										await editor.save.flush({ throwOnError: true });
									} catch {
										throw new Error(
											"An edit ran, but the project could not be saved. Inspect the timeline before reloading or retrying.",
										);
									}
									if (
										editor.project.getActiveOrNull()?.metadata.id !==
											projectId ||
										editor.scenes.getActiveSceneOrNull()?.id !== scene.id
									)
										throw new Error(
											"The project changed while saving an edit. Inspect the original timeline before retrying.",
										);
								}
								return receipt;
							},
						);
					} finally {
						await refresh();
					}
				},
				(name) => setActivity(editorToolActivity(name)),
				async (child) => {
					await store.specialist(task.id, child);
					await refresh();
				},
				assistant,
			);
			const reply = directorReplySchema.parse(data);
			if (!controller.signal.aborted) {
				const ids = new Set(reply.clipIds);
				await store.finish(task.id, "completed", {
					answer: reply.answer,
					usage: reply.usage,
					toolCalls: reply.toolCalls,
					clips: (readDirectorProject(editor)?.clips ?? project.clips).filter(
						({ id }) => ids.has(id),
					),
				});
				await refresh();
			}
		} catch (cause) {
			if (!controller.signal.aborted) {
				const message = (
					cause instanceof Error
						? cause.message
						: `The ${assistant} request failed.`
				).slice(0, 2000);
				try {
					await store.finish(task.id, "failed", { error: message });
					await refresh();
				} catch {
					if (journal.current === store)
						setError(
							"Task history could not be saved. Inspect the timeline before retrying.",
						);
				}
			}
		} finally {
			if (pending.current === controller) {
				pending.current = null;
				activeTask.current = null;
				setSending(false);
			}
		}
	};

	const jump = (sceneId: string, clipId: string) => {
		const scene = editor.scenes.getActiveSceneOrNull();
		const clip =
			scene?.id === sceneId
				? sceneTracks(scene)
						.flatMap(
							(track) =>
								track.elements as readonly import("@/timeline/types").TimelineElement[],
						)
						.find(({ id }) => id === clipId)
				: undefined;
		if (!clip) {
			toast.error("That clip is no longer in the active scene.");
			return;
		}
		editor.playback.seek({ time: clip.startTime });
	};

	return (
		<section
			id={domId("panel")}
			aria-label={isEditor ? "Editor" : "Director"}
			className="panel bg-background flex h-full min-h-0 min-w-0 flex-col rounded-sm border"
		>
			<div className="flex shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
				<h2 className="text-sm font-medium">
					{isEditor ? "Editor" : "Director"}
				</h2>
				<Button variant="ghost" size="sm" onClick={onClose}>
					Properties
				</Button>
			</div>
			<ScrollArea className="min-h-0 flex-1">
				<div className="flex flex-col gap-3 p-3">
					<p className="text-muted-foreground text-xs break-words">
						{projectName} ·{" "}
						{selectionCount ? `${selectionCount} selected` : "Active scene"}
						{activeBrand && !isEditor
							? ` · ${activeBrand.channel} / ${activeBrand.series}`
							: ""}
					</p>
					<Button
						variant="ghost"
						size="sm"
						className="self-start"
						onClick={() =>
							useAssetsPanelStore.getState().setActiveTab("production")
						}
					>
						Open production draft
					</Button>
					<details className="group/settings">
						<summary className="text-muted-foreground hover:text-foreground focus-visible:outline focus-visible:outline-ring cursor-pointer rounded-sm py-1 text-xs">
							Settings · {model.label}
						</summary>
						<div className="mt-2 flex flex-col gap-2">
							<details className="rounded-md border p-2">
								<summary className="cursor-pointer text-sm">
									Provider and model
								</summary>
								<fieldset
									disabled={sending}
									className="mt-2 flex min-w-0 flex-col gap-2"
								>
									<Label htmlFor={domId("provider")}>Provider</Label>
									<select
										id={domId("provider")}
										className="bg-input w-full min-w-0 rounded-md border p-1.5 text-sm"
										value={model.provider}
										onChange={(event) =>
											chooseModel(
												chatModels.find(
													({ provider }) => provider === event.target.value,
												),
											)
										}
									>
										{Object.entries(directorProviders)
											.filter(([id]) => id !== "deepseek")
											.map(([id, info]) => (
												<option key={id} value={id}>
													{info.label}
												</option>
											))}
									</select>
									<Label htmlFor={domId("model")}>Model</Label>
									<select
										id={domId("model")}
										className="bg-input w-full min-w-0 rounded-md border p-1.5 text-sm"
										aria-describedby={domId("model-rates")}
										value={model.id}
										onChange={(event) =>
											chooseModel(
												chatModels.find(({ id }) => id === event.target.value),
											)
										}
									>
										{chatModels
											.filter(({ provider }) => provider === model.provider)
											.map((option) => (
												<option key={option.id} value={option.id}>
													{option.label} · {directorModelPrice(option)}
												</option>
											))}
									</select>
									<p
										id={domId("model-rates")}
										className="text-muted-foreground text-xs"
									>
										{model.hint}. Prices are USD per 1M input / output tokens at
										base rates. Usage varies by request.{" "}
										<a
											className="underline underline-offset-2"
											href={provider.pricing}
											target="_blank"
											rel="noreferrer"
										>
											Pricing
										</a>
									</p>
								</fieldset>
							</details>
							<DirectorBudgetBanner />
							<OpenArtConnector projectId={projectId} />
							{!isEditor && (
								<details className="rounded-md border p-2">
									<summary className="cursor-pointer text-sm">
										Channel, series and Brand Kit
									</summary>
									<fieldset
										disabled={sending}
										className="mt-2 flex min-w-0 flex-col gap-2"
									>
										<Label htmlFor="director-brand">Saved series</Label>
										<select
											id="director-brand"
											className="bg-input w-full min-w-0 rounded-md border p-1.5 text-sm"
											value={activeId}
											onChange={(event) => selectBrand(event.target.value)}
										>
											<option value="">No kit / new series</option>
											{brands.map(({ id, channel, series }) => (
												<option value={id} key={id}>
													{channel} / {series}
												</option>
											))}
										</select>
										<Label htmlFor="director-channel">Channel</Label>
										<Input
											id="director-channel"
											value={draft.channel}
											maxLength={100}
											onChange={(event) =>
												setDraft({ ...draft, channel: event.target.value })
											}
										/>
										<Label htmlFor="director-series">Series</Label>
										<Input
											id="director-series"
											value={draft.series}
											maxLength={100}
											onChange={(event) =>
												setDraft({ ...draft, series: event.target.value })
											}
										/>
										<Label htmlFor="director-notes">
											Brand Kit and episode notes
										</Label>
										<Textarea
											id="director-notes"
											value={draft.notes}
											maxLength={4000}
											rows={4}
											placeholder="Audience, style, recurring characters, voices and past episodes…"
											onChange={(event) =>
												setDraft({ ...draft, notes: event.target.value })
											}
										/>
										<Button variant="outline" size="sm" onClick={saveBrand}>
											Save and use
										</Button>
									</fieldset>
								</details>
							)}
							<p className="text-muted-foreground text-xs">
								Sending shares your question, recent conversation, selected
								notes, and scene metadata with {provider.label}.
							</p>
						</div>
					</details>
					{isEditor && <EditPlanPanel draft={editDraft} />}
					{turns.length === 0 && !isEditor && (
						<div className="flex flex-wrap gap-1.5">
							{[
								"What would you change here?",
								"Pitch the next episode.",
								"Outline a short script.",
							].map((prompt) => (
								<Button
									key={prompt}
									variant="outline"
									size="sm"
									disabled={sending}
									onClick={() => setQuestion(prompt)}
									className="h-auto min-h-7 whitespace-normal text-left"
								>
									{prompt}
								</Button>
							))}
						</div>
					)}
					<div className="flex flex-col gap-3" aria-live="polite">
						{turns.map((turn) => (
							<article key={turn.id} className="flex flex-col gap-2 text-sm">
								<p className="bg-accent rounded-md p-2 font-medium break-words">
									{turn.question}
								</p>
								{turn.specialists.map((child) => (
									<details
										key={child.id}
										className="text-muted-foreground text-xs"
									>
										<summary className="cursor-pointer rounded-sm py-1 focus-visible:outline focus-visible:outline-ring">
											Story Director ·{" "}
											{child.status === "running" &&
											turn.id !== activeTask.current?.id
												? "unfinished"
												: child.status}
										</summary>
										<p>
											Story Direction v{child.skillVersion} · Scoped child task
										</p>
										<p className="whitespace-pre-wrap">
											{child.tools
												.map((tool) => `${tool.name} · ${tool.status}`)
												.join("\n")}
										</p>
									</details>
								))}
								{turn.answer && (
									<p className="whitespace-pre-wrap break-words leading-relaxed">
										{turn.answer}
									</p>
								)}
								{turn.status !== "completed" && (
									<p
										className="text-muted-foreground text-xs"
										role={
											turn.id === activeTask.current?.id ? "status" : undefined
										}
									>
										{turn.id === activeTask.current?.id && sending
											? activity
											: taskNotice(turn, false)}
									</p>
								)}
								<details className="text-muted-foreground text-xs">
									<summary className="cursor-pointer rounded-sm py-1 focus-visible:outline focus-visible:outline-ring">
										Activity · {turn.model}
									</summary>
									{taskActivity(turn, turn.id === activeTask.current?.id)
										.length ? (
										<ul
											aria-label="Director tool activity"
											className="mt-1 space-y-1"
										>
											{taskActivity(
												turn,
												turn.id === activeTask.current?.id,
											).map((call) => (
												<li key={call.id}>
													{call.name} · {call.status}
													{call.name === "read_project" &&
													call.status === "completed"
														? call.source === "live-editor"
															? " · live timeline"
															: " · snapshot at message send"
														: ""}
												</li>
											))}
										</ul>
									) : null}
									{turn.usage ? (
										<p className="mt-1">
											{turn.usage.input_tokens.toLocaleString()} input /{" "}
											{turn.usage.output_tokens.toLocaleString()} output tokens
										</p>
									) : null}
								</details>
								<div className="flex flex-wrap gap-1">
									{turn.clips.map((clip) => (
										<Button
											key={clip.id}
											variant="outline"
											size="sm"
											onClick={() => jump(turn.sceneId, clip.id)}
											className="max-w-full justify-start"
											title={clip.name}
										>
											{timeLabel(clip.start)}{" "}
											<span className="truncate">{clip.name}</span>
										</Button>
									))}
								</div>
							</article>
						))}
					</div>
					<div ref={threadEnd} />
				</div>
			</ScrollArea>
			<form
				className="flex shrink-0 flex-col gap-2 border-t p-2"
				onSubmit={send}
			>
				{missingKey && <MissingProvider provider={model.provider} />}
				{blockedBy && !sending && (
					<p role="status" className="text-muted-foreground text-xs">
						{blockedBy === "editor"
							? "The Editor is still working."
							: "The Director is still working."}
					</p>
				)}
				{error && (
					<p role="alert" className="text-destructive text-xs break-words">
						{error}
					</p>
				)}
				<Label htmlFor={domId("question")} className="sr-only">
					{isEditor ? "Ask the Editor" : "Ask the Director"}
				</Label>
				<div className="relative">
					<Textarea
						id={domId("question")}
						ref={composer}
						rows={2}
						maxLength={2000}
						disabled={sending}
						value={question}
						onChange={(event) => setQuestion(event.target.value)}
						placeholder={isEditor ? "Ask the Editor…" : "Message Director…"}
						className="min-h-[72px] max-h-40 pr-14 focus-visible:ring-1"
						aria-describedby={domId("composer-help")}
						onKeyDown={handleComposerKeyDown}
					/>
					<Button
						type={sending ? "button" : "submit"}
						onClick={sending ? stop : undefined}
						size="icon"
						className="absolute right-2 bottom-2 size-9 rounded-md"
						disabled={
							!sending && (!question.trim() || !!blockedBy || missingKey)
						}
						aria-label={sending ? "Stop task" : "Send message"}
						title={sending ? "Stop current task" : "Send message (Enter)"}
					>
						<HugeiconsIcon
							icon={sending ? StopIcon : ArrowUp02Icon}
							size={18}
							aria-hidden="true"
						/>
					</Button>
				</div>
				<p
					id={domId("composer-help")}
					className="text-muted-foreground text-xs"
				>
					Enter to send · Shift+Enter for a new line
				</p>
			</form>
		</section>
	);
}
