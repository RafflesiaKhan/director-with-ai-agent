"use client";

import Link from "next/link";
import { HostedNotice } from "@/settings/feature-availability";
import { LibraryStylePicker } from "@/style-library/components/library-style-picker";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { z } from "zod";
import {
	ArrowLeft,
	ArrowRight,
	Copy,
	Download,
	Plus,
	Save,
	Trash2,
	Upload,
} from "lucide-react";
import { BasePage } from "@/app/base-page";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
	compileGuideline,
	type guidelineReferenceSchema,
	referenceRoles,
	captionTreatments,
	cutTypes,
	PACING_PRESETS,
	type Pacing,
	shotMotions,
} from "@/brand-guidelines/schema";
import { openArtImage } from "@/director/series-context";
import {
	captionTreatments as editCaptionTreatments,
	type EditStyle,
	editKinds,
	editTransitions,
} from "@/editing/contract";
import { EDIT_STYLE_PRESETS } from "@/editing/edit-style";
import { DIRECTOR_MODEL_STORAGE_KEY } from "@/director/models";
import { imageReferenceSchema } from "@/production/series";
import type { Guideline } from "@/brand-guidelines/schema";
import {
	emptyGuideline,
	type GuidelineFormError,
	guidelineFormSections,
	guidelineToForm,
	idForName,
	listToText,
	slugifyChannelName,
	textToList,
	validateGuideline,
} from "@/brand-guidelines/form";
import { cn } from "@/utils/ui";

type SectionKey = (typeof guidelineFormSections)[number]["key"];
type GuidelineSummary = { id: string; guideline: Guideline; etag: string };
// biome-ignore lint/suspicious/noExplicitAny: form rows are schema-shaped and vary by section
type JsonRecord = Record<string, any>;

const modes = ["still", "animated-still", "ai-video", "code-drawn"] as const;

function isLocalHost() {
	return (
		typeof window !== "undefined" &&
		["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
	);
}

async function readGuidelines(): Promise<GuidelineSummary[]> {
	const headers = isLocalHost() ? { "X-OpenCut-Workspace": "1" } : undefined;
	const listResponse = await fetch("/api/brand-guidelines", {
		headers,
		cache: "no-store",
	});
	const { ids } = (await listResponse.json()) as { ids: string[] };
	return Promise.all(
		ids.map(async (id) => {
			const response = await fetch(
				`/api/brand-guidelines?id=${encodeURIComponent(id)}`,
				{ headers, cache: "no-store" },
			);
			return {
				id,
				guideline: (await response.json()) as Guideline,
				etag: response.headers.get("ETag") ?? "missing",
			};
		}),
	);
}

function clone<T>(value: T): T {
	return structuredClone(value);
}

function getSection(form: Guideline, key: SectionKey): JsonRecord {
	return (form as JsonRecord)[key] ?? {};
}

function setAt(form: Guideline, path: string, value: unknown): Guideline {
	const next = clone(form) as JsonRecord;
	const parts = path.split(".");
	let current = next;
	for (const part of parts.slice(0, -1)) {
		if (!current[part]) current[part] = {};
		current = current[part];
	}
	current[parts.at(-1) ?? ""] = value;
	return next as Guideline;
}

function removeEmptySections(form: Guideline) {
	const next = clone(form) as JsonRecord;
	for (const section of guidelineFormSections) {
		if (
			section.key !== "identity" &&
			section.key !== "styles" &&
			next[section.key]
		) {
			const value = next[section.key] as JsonRecord;
			if (
				Object.values(value).every(
					(item) =>
						item === undefined ||
						item === "" ||
						(Array.isArray(item) && item.length === 0),
				)
			)
				delete next[section.key];
		}
	}
	return next as Guideline;
}

export default function BrandGuidelinesPage() {
	const [items, setItems] = useState<GuidelineSummary[]>([]);
	const [selectedId, setSelectedId] = useState<string>();
	const [form, setForm] = useState<Guideline>();
	const [etag, setEtag] = useState("missing");
	const [step, setStep] = useState(0);
	const [error, setError] = useState<string>();
	const [notice, setNotice] = useState<string>();
	const [fieldErrors, setFieldErrors] = useState<GuidelineFormError[]>([]);
	const canEdit = isLocalHost();

	const reload = async () => {
		setError(undefined);
		try {
			const next = await readGuidelines();
			setItems(next);
			if (selectedId) {
				const selected = next.find((item) => item.id === selectedId);
				if (selected) {
					setForm(guidelineToForm(selected.guideline));
					setEtag(selected.etag);
				}
			} else {
				// A link such as /brand-guidelines?id=… (from the style library) opens that guideline.
				const wanted = new URLSearchParams(window.location.search).get("id");
				const first = next.find((item) => item.id === wanted) ?? next[0];
				if (first) select(first);
			}
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : "Could not load guidelines.",
			);
		}
	};

	const select = (item: GuidelineSummary) => {
		setSelectedId(item.id);
		setForm(guidelineToForm(item.guideline));
		setEtag(item.etag);
		setStep(0);
		setError(undefined);
		setNotice(undefined);
		setFieldErrors([]);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: initial load only
	useEffect(() => {
		void reload();
		// The page intentionally loads the workspace once; saves update local state.
	}, []);

	const save = async (ready: boolean) => {
		if (!form || !canEdit) return;
		setError(undefined);
		setNotice(undefined);
		setFieldErrors([]);
		const checked = validateGuideline(form);
		if ("errors" in checked) {
			setFieldErrors(checked.errors);
			setStep(checked.errors[0].section);
			setError(
				`Fix ${checked.errors.length === 1 ? "this field" : `these ${checked.errors.length} fields`} before saving: ${checked.errors
					.map(
						(item) =>
							`${guidelineFormSections[item.section].label} › ${item.path}`,
					)
					.join(", ")}.`,
			);
			return;
		}
		const isNew = etag === "missing";
		if (isNew && items.some((item) => item.id === checked.value.id)) {
			setStep(0);
			setError(
				`A guideline with id "${checked.value.id}" already exists. Change the channel name or guideline id.`,
			);
			return;
		}
		const value = removeEmptySections({
			...checked.value,
			status: ready ? "ready" : "draft",
		});
		try {
			const response = await fetch("/api/brand-guidelines", {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					"X-OpenCut-Workspace": "1",
					"If-Match": etag,
				},
				body: JSON.stringify(value),
			});
			if (response.status === 409) throw new Error("CONFLICT");
			if (!response.ok)
				throw new Error(
					(await response.json()).error ?? "Guideline save failed.",
				);
			const saved = (await response.json()) as Guideline;
			setForm(saved);
			setEtag(response.headers.get("ETag") ?? "missing");
			setSelectedId(saved.id);
			setNotice(
				ready ? `Ready revision ${saved.revision} saved.` : "Draft saved.",
			);
			await reload();
		} catch (cause) {
			setError(
				cause instanceof Error && cause.message === "CONFLICT"
					? "This guideline changed elsewhere. Your form is still intact; reload to replace it."
					: cause instanceof Error
						? cause.message
						: "Guideline save failed.",
			);
		}
	};

	const startNew = () => {
		const next = emptyGuideline();
		setSelectedId(undefined);
		setForm(next);
		setEtag("missing");
		setStep(0);
		setError(undefined);
		setNotice(undefined);
		setFieldErrors([]);
	};

	const duplicate = () => {
		if (!form) return;
		const name = `${form.identity.channelName} Copy`;
		const next = {
			...clone(form),
			id: slugifyChannelName(name),
			status: "draft" as const,
			revision: 0,
			identity: { ...form.identity, channelName: name },
		};
		setSelectedId(undefined);
		setForm(next);
		setEtag("missing");
		setError(undefined);
		setFieldErrors([]);
		setNotice("Duplicate is ready to save as a workspace copy.");
	};

	const exportMarkdown = async () => {
		if (!form) return;
		const response = await fetch(
			`/api/brand-guidelines?id=${encodeURIComponent(form.id)}&format=markdown`,
			{ headers: { "X-OpenCut-Workspace": "1" } },
		);
		if (!response.ok) return setError("Markdown export failed.");
		const link = document.createElement("a");
		link.href = URL.createObjectURL(await response.blob());
		link.download = `${form.id}-guideline.md`;
		link.click();
		URL.revokeObjectURL(link.href);
	};

	return (
		<BasePage
			maxWidth="full"
			title="Brand guidelines"
			description={
				<>
					Create the channel brief that the Director uses for every draft.
					Looking for a look?{" "}
					<Link href="/style-library" className="underline underline-offset-2">
						Browse the style library
					</Link>
					.
				</>
			}
		>
			<div className="mx-auto grid w-full max-w-7xl gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
				<Card className="h-fit">
					<CardHeader>
						<div className="flex items-center justify-between gap-2">
							<CardTitle>Guidelines</CardTitle>
							{canEdit && (
								<Button size="sm" onClick={startNew}>
									<Plus />
									New
								</Button>
							)}
						</div>
						<CardDescription>
							{canEdit
								? "Workspace copies and bundled seeds"
								: "Bundled read-only seeds"}
							{!canEdit && (
								<HostedNotice feature="Brand guideline workspace files" />
							)}
						</CardDescription>
					</CardHeader>
					<CardContent className="flex flex-col gap-2">
						{items.map((item) => (
							<button
								key={item.id}
								type="button"
								onClick={() => select(item)}
								className={cn(
									"rounded-lg border p-3 text-left hover:bg-accent",
									selectedId === item.id && "border-primary bg-accent",
								)}
							>
								<span className="block font-medium">
									{item.guideline.identity.channelName}
								</span>
								<span className="text-muted-foreground text-xs">
									{item.guideline.status} · revision {item.guideline.revision}
								</span>
							</button>
						))}
						{!items.length && (
							<p className="text-muted-foreground text-sm">
								Loading guidelines…
							</p>
						)}
					</CardContent>
				</Card>
				{form ? (
					<Editor
						form={form}
						setForm={setForm}
						step={step}
						setStep={setStep}
						canEdit={canEdit}
						error={error}
						fieldErrors={fieldErrors}
						isNew={etag === "missing"}
						notice={notice}
						save={save}
						reload={reload}
						duplicate={duplicate}
						exportMarkdown={exportMarkdown}
					/>
				) : (
					<Card>
						<CardContent className="p-8">
							<p className="text-muted-foreground">
								Select a guideline to inspect it.
							</p>
						</CardContent>
					</Card>
				)}
			</div>
		</BasePage>
	);
}

function Editor({
	form,
	setForm,
	step,
	setStep,
	canEdit,
	error,
	fieldErrors,
	isNew,
	notice,
	save,
	reload,
	duplicate,
	exportMarkdown,
}: {
	form: Guideline;
	setForm: (value: Guideline) => void;
	step: number;
	setStep: (value: number) => void;
	canEdit: boolean;
	error?: string;
	fieldErrors: GuidelineFormError[];
	isNew: boolean;
	notice?: string;
	save: (ready: boolean) => Promise<void>;
	reload: () => Promise<void>;
	duplicate: () => void;
	exportMarkdown: () => Promise<void>;
}) {
	const section = guidelineFormSections[step];
	const summary = useMemo(() => compileGuideline(form), [form]);
	const update = (path: string, value: unknown) =>
		setForm(setAt(form, path, value));
	const updateList = (path: string, value: string) =>
		update(path, textToList(value));
	const s = getSection(form, section.key);
	const errorFor = (path: string) =>
		fieldErrors.find((item) => item.path === path)?.message;
	return (
		<Card className="min-w-0">
			<CardHeader className="gap-4">
				<div className="flex flex-wrap items-start justify-between gap-3">
					<div>
						<CardTitle>
							{form.identity.channelName || "New guideline"}
						</CardTitle>
						<CardDescription>
							{form.id} · {form.status} · revision {form.revision}
							{!canEdit && " · read-only"}
						</CardDescription>
					</div>
					<div className="flex flex-wrap gap-2">
						<Button variant="outline" size="sm" onClick={exportMarkdown}>
							<Download />
							Export Markdown
						</Button>
						{canEdit && (
							<>
								<Button variant="outline" size="sm" onClick={duplicate}>
									<Copy />
									Duplicate
								</Button>
								<Button size="sm" onClick={() => void save(false)}>
									<Save />
									Save draft
								</Button>
								<Button size="sm" onClick={() => void save(true)}>
									Mark ready
								</Button>
							</>
						)}
					</div>
				</div>
				{error && (
					<div className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive">
						<p>{error}</p>
						{error.includes("changed elsewhere") && (
							<Button
								variant="outline"
								size="sm"
								className="mt-2"
								onClick={() => void reload()}
							>
								Reload
							</Button>
						)}
					</div>
				)}
				{notice && <p className="text-sm text-primary">{notice}</p>}
			</CardHeader>
			<CardContent className="grid gap-6 xl:grid-cols-[180px_minmax(0,1fr)_300px]">
				<nav className="flex gap-1 overflow-x-auto xl:flex-col">
					{guidelineFormSections.map((item, index) => (
						<button
							type="button"
							key={item.key}
							onClick={() => setStep(index)}
							className={cn(
								"whitespace-nowrap rounded-md px-3 py-2 text-left text-sm",
								index === step
									? "bg-accent font-medium"
									: "text-muted-foreground hover:bg-accent/60",
								fieldErrors.some((error) => error.section === index) &&
									"text-destructive",
							)}
						>
							{index + 1}. {item.label}
						</button>
					))}
				</nav>
				<div className="min-w-0 space-y-4">
					{section.key === "identity" && (
						<>
							<TextField
								label="Channel name"
								required
								error={errorFor("identity.channelName")}
								value={form.identity.channelName}
								onChange={(value) =>
									setForm({
										...setAt(form, "identity.channelName", value),
										id: isNew
											? idForName(form.id, form.identity.channelName, value)
											: form.id,
									})
								}
							/>
							<TextField
								label="Guideline id"
								required
								error={errorFor("id")}
								disabled={!isNew}
								value={form.id}
								onChange={(value) => update("id", slugifyChannelName(value))}
							/>
							<TextField
								label="Niche"
								value={form.identity.niche}
								onChange={(value) => update("identity.niche", value)}
							/>
							<TextField
								label="Viewer promise"
								value={form.identity.viewerPromise}
								onChange={(value) => update("identity.viewerPromise", value)}
							/>
							<TextField
								label="Emotional position"
								value={form.identity.emotionalPosition}
								onChange={(value) =>
									update("identity.emotionalPosition", value)
								}
							/>
							<ListField
								label="Languages"
								value={form.identity.languages}
								onChange={(value) => updateList("identity.languages", value)}
							/>
							<ListField
								label="Platforms"
								value={form.identity.platforms}
								onChange={(value) => updateList("identity.platforms", value)}
							/>
							<TextField
								label="Notes"
								value={form.identity.notes}
								onChange={(value) => update("identity.notes", value)}
							/>
						</>
					)}
					{section.key === "audience" && (
						<>
							<TextField
								label="Who they are"
								value={s.whoTheyAre}
								onChange={(value) => update("audience.whoTheyAre", value)}
							/>
							<TextField
								label="What they know"
								value={s.whatTheyKnow}
								onChange={(value) => update("audience.whatTheyKnow", value)}
							/>
							<TextField
								label="What they care about"
								value={s.whatTheyCareAbout}
								onChange={(value) =>
									update("audience.whatTheyCareAbout", value)
								}
							/>
							<TextField
								label="Avoid"
								value={s.avoid}
								onChange={(value) => update("audience.avoid", value)}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("audience.notes", value)}
							/>
						</>
					)}
					{section.key === "editorial" && (
						<>
							<ListField
								label="Principles"
								value={s.principles}
								onChange={(value) => updateList("editorial.principles", value)}
							/>
							<TextField
								label="Claim and evidence"
								value={s.claimAndEvidence}
								onChange={(value) =>
									update("editorial.claimAndEvidence", value)
								}
							/>
							<TextField
								label="Sensitive topics"
								value={s.sensitiveTopics}
								onChange={(value) => update("editorial.sensitiveTopics", value)}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("editorial.notes", value)}
							/>
						</>
					)}
					{section.key === "storyAndHooks" && (
						<>
							<ListField
								label="Beats"
								value={s.beats}
								onChange={(value) => updateList("storyAndHooks.beats", value)}
							/>
							<TextField
								label="Hook type"
								value={s.hookType}
								onChange={(value) => update("storyAndHooks.hookType", value)}
							/>
							<TextField
								label="Hook length"
								value={s.hookLength}
								onChange={(value) => update("storyAndHooks.hookLength", value)}
							/>
							<ListField
								label="Good hooks"
								value={s.goodHooks}
								onChange={(value) =>
									updateList("storyAndHooks.goodHooks", value)
								}
							/>
							<ListField
								label="Bad hooks"
								value={s.badHooks}
								onChange={(value) =>
									updateList("storyAndHooks.badHooks", value)
								}
							/>
							<TextField
								label="Main body pattern"
								value={s.mainBodyPattern}
								onChange={(value) =>
									update("storyAndHooks.mainBodyPattern", value)
								}
							/>
							<TextField
								label="Ending pattern"
								value={s.endingPattern}
								onChange={(value) =>
									update("storyAndHooks.endingPattern", value)
								}
							/>
							<TextField
								label="Call to action"
								value={s.callToAction}
								onChange={(value) =>
									update("storyAndHooks.callToAction", value)
								}
							/>
							<TextField
								label="Reading level"
								value={s.readingLevel}
								onChange={(value) =>
									update("storyAndHooks.readingLevel", value)
								}
							/>
							<TextField
								label="Sentence length"
								value={s.sentenceLength}
								onChange={(value) =>
									update("storyAndHooks.sentenceLength", value)
								}
							/>
							<TextField
								label="Episode development process (how the Director works with you)"
								value={s.developmentProcess}
								onChange={(value) =>
									update("storyAndHooks.developmentProcess", value)
								}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("storyAndHooks.notes", value)}
							/>
						</>
					)}
					{section.key === "narration" && (
						<>
							<TextField
								label="Narrator persona"
								value={s.narratorPersona}
								onChange={(value) => update("narration.narratorPersona", value)}
							/>
							<Rows
								title="Voice cast"
								rows={s.voiceCast ?? []}
								empty={{ name: "" }}
								onChange={(rows) => update("narration.voiceCast", rows)}
								fields={[
									"name",
									"provider",
									"model",
									"voiceId",
									"languageAccent",
									"deliveryNotes",
								]}
							/>
							<TextField
								label="Words per second"
								type="number"
								value={s.wordsPerSecond}
								onChange={(value) =>
									update(
										"narration.wordsPerSecond",
										value ? Number(value) : undefined,
									)
								}
							/>
							<Rows
								title="Pronunciation"
								rows={s.pronunciation ?? []}
								empty={{ word: "", pronunciation: "" }}
								onChange={(rows) => update("narration.pronunciation", rows)}
								fields={["word", "pronunciation"]}
							/>
							<TextField
								label="Preferred approach"
								value={s.preferredApproach}
								onChange={(value) =>
									update("narration.preferredApproach", value)
								}
							/>
							<TextField
								label="Fallback rules"
								value={s.fallbackRules}
								onChange={(value) => update("narration.fallbackRules", value)}
							/>
							<label
								className="flex flex-col gap-1 text-sm"
								htmlFor="brand-voice-writing-guide"
							>
								<span className="font-medium">
									Voice model writing guide
									<span className="text-muted-foreground">
										{" "}
										(how the Director writes for the chosen voice model)
									</span>
								</span>
								<Textarea
									id="brand-voice-writing-guide"
									aria-label="Voice model writing guide"
									className="min-h-48"
									value={s.scriptGuide ?? ""}
									onChange={(event) =>
										update("narration.scriptGuide", event.target.value)
									}
								/>
							</label>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("narration.notes", value)}
							/>
						</>
					)}
					{section.key === "visualIdentity" && (
						<>
							<Rows
								title="Recurring characters"
								rows={s.recurringCharacters ?? []}
								empty={{
									name: "",
									canon: "",
									characterLock: "",
									expressions: [],
								}}
								onChange={(rows) =>
									update("visualIdentity.recurringCharacters", rows)
								}
								fields={["name", "canon", "characterLock", "expressions"]}
								listFields={["expressions"]}
							/>
							<OpenArtProject
								projectId={form.productionDefaults?.openartProjectId}
								projectName={form.productionDefaults?.openartProjectName}
								canEdit={canEdit}
								onChange={(project) =>
									setForm(
										setAt(
											setAt(
												form,
												"productionDefaults.openartProjectId",
												project?.id,
											),
											"productionDefaults.openartProjectName",
											project?.name,
										),
									)
								}
							/>
							<ReferenceImages
								projectId={form.productionDefaults?.openartProjectId}
								references={s.referenceImages ?? []}
								characters={(s.recurringCharacters ?? [])
									.map((character: { name?: string }) => character.name)
									.filter(Boolean)}
								canEdit={canEdit}
								onChange={(rows) =>
									update("visualIdentity.referenceImages", rows)
								}
							/>
							<ListField
								label="Palette"
								value={s.palette}
								onChange={(value) =>
									updateList("visualIdentity.palette", value)
								}
							/>
							<PaletteSwatches palette={s.palette ?? []} />
							<TextField
								label="Illustration style"
								value={s.illustrationStyle}
								onChange={(value) =>
									update("visualIdentity.illustrationStyle", value)
								}
							/>
							<ListField
								label="Prompt fragments"
								value={s.promptFragments}
								onChange={(value) =>
									updateList("visualIdentity.promptFragments", value)
								}
							/>
							<ListField
								label="Negative constraints"
								value={s.negativeConstraints}
								onChange={(value) =>
									updateList("visualIdentity.negativeConstraints", value)
								}
							/>
							<TextField
								label="Composition"
								value={s.composition}
								onChange={(value) =>
									update("visualIdentity.composition", value)
								}
							/>
							<TextField
								label="Backgrounds"
								value={s.backgrounds}
								onChange={(value) =>
									update("visualIdentity.backgrounds", value)
								}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("visualIdentity.notes", value)}
							/>
						</>
					)}
					{section.key === "captions" && (
						<>
							<TextField
								label="Style"
								value={s.style}
								onChange={(value) => update("captions.style", value)}
							/>
							<TextField
								label="Font"
								value={s.font}
								onChange={(value) => update("captions.font", value)}
							/>
							<TextField
								label="Size"
								value={s.size}
								onChange={(value) => update("captions.size", value)}
							/>
							<TextField
								label="Colour"
								value={s.colour}
								onChange={(value) => update("captions.colour", value)}
							/>
							<TextField
								label="Background"
								value={s.background}
								onChange={(value) => update("captions.background", value)}
							/>
							<TextField
								label="Position"
								value={s.position}
								onChange={(value) => update("captions.position", value)}
							/>
							<TextField
								label="Safe area"
								value={s.safeArea}
								onChange={(value) => update("captions.safeArea", value)}
							/>
							<TextField
								label="Words per line"
								type="number"
								value={s.wordsPerLine}
								onChange={(value) =>
									update(
										"captions.wordsPerLine",
										value ? Number(value) : undefined,
									)
								}
							/>
							<label className="flex items-center gap-2 text-sm">
								<input
									type="checkbox"
									checked={s.oneLine ?? false}
									onChange={(event) =>
										update("captions.oneLine", event.target.checked)
									}
								/>{" "}
								One line
							</label>
							<TextField
								label="Emphasis"
								value={s.emphasis}
								onChange={(value) => update("captions.emphasis", value)}
							/>
							<TextField
								label="Animation"
								value={s.animation}
								onChange={(value) => update("captions.animation", value)}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("captions.notes", value)}
							/>
						</>
					)}
					{section.key === "sound" && (
						<>
							<TextField
								label="Music mood"
								value={s.musicMood}
								onChange={(value) => update("sound.musicMood", value)}
							/>
							<TextField
								label="Music loudness"
								value={s.musicLoudness}
								onChange={(value) => update("sound.musicLoudness", value)}
							/>
							<TextField
								label="SFX style"
								value={s.sfxStyle}
								onChange={(value) => update("sound.sfxStyle", value)}
							/>
							<ListField
								label="Signature sounds"
								value={s.signatureSounds}
								onChange={(value) => updateList("sound.signatureSounds", value)}
							/>
							<TextField
								label="Sources and licences"
								value={s.sourcesAndLicences}
								onChange={(value) => update("sound.sourcesAndLicences", value)}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("sound.notes", value)}
							/>
						</>
					)}
					{section.key === "titlesAndThumbnails" && (
						<>
							<ListField
								label="Title patterns"
								value={s.titlePatterns}
								onChange={(value) =>
									updateList("titlesAndThumbnails.titlePatterns", value)
								}
							/>
							<TextField
								label="Thumbnail composition"
								value={s.thumbnailComposition}
								onChange={(value) =>
									update("titlesAndThumbnails.thumbnailComposition", value)
								}
							/>
							<TextField
								label="Text rules"
								value={s.textRules}
								onChange={(value) =>
									update("titlesAndThumbnails.textRules", value)
								}
							/>
							<ListField
								label="Examples"
								value={s.examples}
								onChange={(value) =>
									updateList("titlesAndThumbnails.examples", value)
								}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("titlesAndThumbnails.notes", value)}
							/>
						</>
					)}
					{section.key === "productionDefaults" && (
						<>
							<TextField
								label="Default style id"
								value={s.defaultStyleId}
								onChange={(value) =>
									update("productionDefaults.defaultStyleId", value)
								}
							/>
							<label className="flex flex-col gap-1 text-sm">
								<span className="font-medium">Default production mode</span>
								<select
									className="h-9 rounded-md border bg-input px-3"
									value={s.defaultProductionMode ?? ""}
									onChange={(event) =>
										update(
											"productionDefaults.defaultProductionMode",
											event.target.value || undefined,
										)
									}
								>
									<option value="">Not specified</option>
									{modes.map((mode) => (
										<option key={mode}>{mode}</option>
									))}
								</select>
							</label>
							<div className="space-y-2">
								<Label>Allowed production modes</Label>
								{modes.map((mode) => (
									<label
										key={mode}
										className="mr-4 inline-flex items-center gap-2 text-sm"
									>
										<input
											type="checkbox"
											checked={(s.allowedProductionModes ?? []).includes(mode)}
											onChange={(event) =>
												update(
													"productionDefaults.allowedProductionModes",
													event.target.checked
														? [...(s.allowedProductionModes ?? []), mode]
														: (s.allowedProductionModes ?? []).filter(
																(item: string) => item !== mode,
															),
												)
											}
										/>
										{mode}
									</label>
								))}
							</div>
							<TextField
								label="Aspect ratio"
								value={s.aspectRatio}
								onChange={(value) =>
									update("productionDefaults.aspectRatio", value)
								}
							/>
							<TextField
								label="Target duration"
								value={s.targetDuration}
								onChange={(value) =>
									update("productionDefaults.targetDuration", value)
								}
							/>
							<TextField
								label="Cost ceiling"
								value={s.costCeiling}
								onChange={(value) =>
									update("productionDefaults.costCeiling", value)
								}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("productionDefaults.notes", value)}
							/>
						</>
					)}
					{section.key === "examples" && (
						<>
							<ListField
								label="Approved scripts"
								value={s.approvedScripts}
								onChange={(value) =>
									updateList("examples.approvedScripts", value)
								}
							/>
							<ListField
								label="Reference videos"
								value={s.referenceVideos}
								onChange={(value) =>
									updateList("examples.referenceVideos", value)
								}
							/>
							<ListField
								label="Accepted scenes"
								value={s.acceptedScenes}
								onChange={(value) =>
									updateList("examples.acceptedScenes", value)
								}
							/>
							<ListField
								label="Do pairs"
								value={s.doPairs}
								onChange={(value) => updateList("examples.doPairs", value)}
							/>
							<ListField
								label="Don't pairs"
								value={s.dontPairs}
								onChange={(value) => updateList("examples.dontPairs", value)}
							/>
							<TextField
								label="Notes"
								value={s.notes}
								onChange={(value) => update("examples.notes", value)}
							/>
						</>
					)}
					{section.key === "styles" && (
						<Rows
							title="Styles"
							rows={form.styles}
							empty={{
								id: "style-1",
								name: "",
								visualPromptFragments: [],
								negativeConstraints: [],
							}}
							onChange={(rows) =>
								setForm({ ...form, styles: rows as Guideline["styles"] })
							}
							fields={[
								"id",
								"name",
								"storyRules",
								"visualPromptFragments",
								"negativeConstraints",
								"notes",
							]}
							listFields={["visualPromptFragments", "negativeConstraints"]}
						/>
					)}
					{section.key === "styles" && (
						<LibraryStylePicker guideline={form} onChange={setForm} />
					)}
					{section.key === "styles" && (
						<LearnStyleEditor
							styles={form.styles}
							onLearn={(index, learned) =>
								setForm({
									...form,
									styles: form.styles.map((style, at) =>
										at === index ? { ...style, ...learned } : style,
									) as Guideline["styles"],
								})
							}
						/>
					)}
					{section.key === "styles" && (
						<PacingEditor
							styles={form.styles}
							onChange={(index, pacing) =>
								setForm({
									...form,
									styles: form.styles.map((style, at) =>
										at === index ? { ...style, pacing } : style,
									) as Guideline["styles"],
								})
							}
						/>
					)}
					{section.key === "styles" && (
						<EditingEditor
							styles={form.styles}
							onChange={(index, editing) =>
								setForm({
									...form,
									styles: form.styles.map((style, at) =>
										at === index ? { ...style, editing } : style,
									) as Guideline["styles"],
								})
							}
						/>
					)}
				</div>
				<Card className="h-fit bg-accent/30">
					<CardHeader>
						<CardTitle className="text-base">Live Director brief</CardTitle>
						<CardDescription>Compiled from the current form.</CardDescription>
					</CardHeader>
					<CardContent>
						<pre className="whitespace-pre-wrap text-xs leading-relaxed">
							{summary}
						</pre>
					</CardContent>
				</Card>
			</CardContent>
			<div className="flex flex-wrap justify-between gap-2 border-t p-6">
				<Button
					variant="outline"
					disabled={step === 0}
					onClick={() => setStep(step - 1)}
				>
					<ArrowLeft />
					Back
				</Button>
				<div className="flex gap-2">
					{step < guidelineFormSections.length - 1 ? (
						<Button onClick={() => setStep(step + 1)}>
							Next
							<ArrowRight />
						</Button>
					) : (
						<Button onClick={() => setStep(0)}>Review identity</Button>
					)}
				</div>
			</div>
		</Card>
	);
}

type LearnResponse = {
	pacing: Pacing;
	editing: EditStyle;
	marks: Record<string, "measured" | "judged" | "guessed">;
	numbers: Record<string, number>;
	source: { url?: string; title: string; channel?: string; fileName?: string };
	judgement: { look: string; notes: string } | null;
	judgeError?: string;
	judgedBy?: string;
};
const MARK_CLASS = {
	measured: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
	judged: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
	guessed: "bg-amber-500/15 text-amber-700 dark:text-amber-300",
} as const;
const learnedRows = (r: LearnResponse) =>
	[
		[
			"Shot length",
			`${r.pacing.shotSeconds.min}–${r.pacing.shotSeconds.max} s`,
			"pacing.shotSeconds",
		],
		["Between shots", r.pacing.cut, "pacing.cut"],
		["Motion inside a shot", r.pacing.shotMotion, "pacing.shotMotion"],
		["Captions", r.editing.captions, "editing.captions"],
		[
			"Shot mix",
			`${r.pacing.shotMix.newImages}% new, ${r.pacing.shotMix.variants}% variants, ${r.pacing.shotMix.crops}% crops, ${r.pacing.shotMix.cards}% cards`,
			"pacing.shotMix",
		],
		["Between scenes", r.editing.sceneTransition, "editing.sceneTransition"],
		[
			"Longest still picture",
			`${r.editing.stillLimitSeconds} s`,
			"editing.stillLimitSeconds",
		],
		[
			"Emphasis per 10 s",
			String(r.editing.emphasisPer10s),
			"editing.emphasisPer10s",
		],
		[
			"Sounds per 10 s",
			String(Math.round(r.editing.soundsPer10s * 10) / 10),
			"editing.soundsPer10s",
		],
	] as const;

/** Fills a style's pacing and editing from a reference video (plan 29 · E7). */
function LearnStyleEditor({
	styles,
	onLearn,
}: {
	styles: Guideline["styles"];
	onLearn: (
		index: number,
		learned: Pick<
			Guideline["styles"][number],
			"pacing" | "editing" | "learnedFrom"
		>,
	) => void;
}) {
	const [index, setIndex] = useState(0);
	const [url, setUrl] = useState("");
	const [file, setFile] = useState<File | null>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [result, setResult] = useState<LearnResponse | null>(null);
	const learn = async () => {
		setBusy(true);
		setError("");
		setResult(null);
		const model = localStorage.getItem(DIRECTOR_MODEL_STORAGE_KEY) ?? "";
		const body = file ? new FormData() : null;
		if (body && file) {
			body.set("file", file);
			body.set("model", model);
		}
		try {
			const response = await fetch("/api/editing/learn-style", {
				method: "POST",
				...(body
					? { body }
					: {
							headers: { "Content-Type": "application/json" },
							body: JSON.stringify({ url: url.trim(), model }),
						}),
			});
			const json = await response.json().catch(() => null);
			if (!response.ok)
				throw new Error(json?.error ?? "The style could not be learned.");
			setResult(json as LearnResponse);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "The style could not be learned.",
			);
		} finally {
			setBusy(false);
		}
	};
	const style = styles[index];
	return (
		<div className="space-y-3">
			<div>
				<h3 className="font-medium">Learn from a video</h3>
				<p className="text-muted-foreground text-sm">
					Paste a reference link or pick a video file. The first 4 minutes are
					measured (shot length, cuts, motion) and a contact sheet is judged by
					your Director model (captions, shot mix). Each value says whether it
					was measured, judged or guessed. Only for references you study, not to
					republish.
				</p>
			</div>
			<div className="grid gap-2 sm:grid-cols-[auto_1fr_auto_auto]">
				<select
					className="h-9 rounded-md border bg-input px-3 text-sm"
					value={index}
					onChange={(event) => setIndex(Number(event.target.value))}
				>
					{styles.map((item, at) => (
						<option key={item.id} value={at}>
							{item.name || item.id}
						</option>
					))}
				</select>
				<Input
					placeholder="https://www.youtube.com/watch?v=…"
					value={url}
					disabled={Boolean(file)}
					onChange={(event) => setUrl(event.target.value)}
				/>
				<Input
					type="file"
					accept="video/*"
					className="max-w-56"
					onChange={(event) => setFile(event.target.files?.[0] ?? null)}
				/>
				<Button
					disabled={busy || !style || (!file && !url.trim())}
					onClick={learn}
				>
					{busy ? "Measuring…" : "Learn"}
				</Button>
			</div>
			{busy && (
				<p className="text-muted-foreground text-sm">
					Fetching and measuring the first 4 minutes; this takes up to a minute.
				</p>
			)}
			{error && <p className="text-destructive text-sm">{error}</p>}
			{result && style && (
				<div className="space-y-2 rounded-md border p-3 text-sm">
					<p className="font-medium">
						{result.source.title}
						{result.source.channel ? ` · ${result.source.channel}` : ""}
					</p>
					<p className="text-muted-foreground">
						Measured over {result.numbers.seconds} s: {result.numbers.hardCuts}{" "}
						hard cuts, {result.numbers.softChanges} soft changes, median shot{" "}
						{result.numbers.shotMedian} s, moving{" "}
						{Math.round(result.numbers.movingShare * 100)}% of the time.
						{result.judgedBy ? ` Frames judged by ${result.judgedBy}.` : ""}
					</p>
					{result.judgeError && (
						<p className="text-amber-700 dark:text-amber-300">
							{result.judgeError}
						</p>
					)}
					<table className="w-full">
						<tbody>
							{learnedRows(result).map(([label, value, mark]) => (
								<tr key={mark} className="border-t">
									<td className="py-1 pr-2">{label}</td>
									<td className="py-1 pr-2">{value}</td>
									<td className="py-1 text-right">
										<span
											className={`rounded px-1.5 py-0.5 text-xs ${MARK_CLASS[result.marks[mark] ?? "guessed"]}`}
										>
											{result.marks[mark] ?? "guessed"}
										</span>
									</td>
								</tr>
							))}
						</tbody>
					</table>
					{result.judgement && (
						<p className="text-muted-foreground">
							{result.judgement.look} {result.judgement.notes}
						</p>
					)}
					<Button
						onClick={() => {
							onLearn(index, {
								pacing: result.pacing,
								editing: result.editing,
								learnedFrom: {
									source: result.source.url ?? result.source.fileName ?? "file",
									title: result.source.title.slice(0, 300),
									at: new Date().toISOString().slice(0, 10),
									marks: result.marks,
									numbers: result.numbers,
									...(result.judgedBy && { judgedBy: result.judgedBy }),
								},
							});
							setResult(null);
						}}
					>
						Use for {style.name || style.id}
					</Button>
				</div>
			)}
			{styles.map(
				(item) =>
					item.learnedFrom && (
						<p key={item.id} className="text-muted-foreground text-sm">
							{item.name || item.id}: learned from{" "}
							{item.learnedFrom.title ?? item.learnedFrom.source} on{" "}
							{item.learnedFrom.at} ·{" "}
							{(["measured", "judged", "guessed"] as const)
								.map(
									(mark) =>
										`${Object.values(item.learnedFrom?.marks ?? {}).filter((value) => value === mark).length} ${mark}`,
								)
								.join(", ")}
						</p>
					),
			)}
		</div>
	);
}

const MIX_FIELDS = [
	["newImages", "New images"],
	["variants", "Variants"],
	["crops", "Crops"],
	["cards", "Cards"],
] as const;

/** Per style: how fast it cuts, what moves and which captions (plan 28). */
function PacingEditor({
	styles,
	onChange,
}: {
	styles: Guideline["styles"];
	onChange: (index: number, pacing: Pacing | undefined) => void;
}) {
	const select = "h-9 rounded-md border bg-input px-3";
	return (
		<div className="space-y-4">
			<div>
				<h3 className="font-medium">Pacing</h3>
				<p className="text-muted-foreground text-sm">
					How often the picture changes, what moves inside a shot, how shots
					change and which captions to use. Pick a preset, then adjust.
				</p>
			</div>
			{styles.map((style, index) => {
				const pacing = style.pacing;
				const set = (next: Partial<Pacing>) =>
					pacing && onChange(index, { ...pacing, ...next, preset: "custom" });
				const mixTotal = pacing
					? Object.values(pacing.shotMix).reduce((sum, value) => sum + value, 0)
					: 100;
				return (
					<div key={style.id} className="space-y-3 rounded-md border p-3">
						<label className="flex flex-col gap-1 text-sm">
							<span className="font-medium">
								{style.name || style.id} · pacing preset
							</span>
							<select
								className={select}
								value={pacing?.preset ?? ""}
								onChange={(event) => {
									const id = event.target.value;
									if (!id) onChange(index, undefined);
									else if (id !== "custom")
										onChange(
											index,
											structuredClone(
												PACING_PRESETS[id as keyof typeof PACING_PRESETS]
													.pacing,
											),
										);
								}}
							>
								<option value="">Not set</option>
								{Object.entries(PACING_PRESETS).map(([id, preset]) => (
									<option key={id} value={id}>
										{preset.name}
									</option>
								))}
								{pacing?.preset === "custom" && (
									<option value="custom">Custom (adjusted)</option>
								)}
							</select>
						</label>
						{pacing && (
							<div className="grid gap-3 sm:grid-cols-2">
								<TextField
									label="Shortest shot (seconds)"
									type="number"
									value={pacing.shotSeconds.min}
									onChange={(value) =>
										set({
											shotSeconds: {
												...pacing.shotSeconds,
												min: Number(value),
											},
										})
									}
								/>
								<TextField
									label="Longest shot (seconds)"
									type="number"
									value={pacing.shotSeconds.max}
									onChange={(value) =>
										set({
											shotSeconds: {
												...pacing.shotSeconds,
												max: Number(value),
											},
										})
									}
								/>
								{(
									[
										["Motion inside a shot", "shotMotion", shotMotions],
										["Change between shots", "cut", cutTypes],
										["Captions", "captions", captionTreatments],
									] as const
								).map(([label, key, options]) => (
									<label key={key} className="flex flex-col gap-1 text-sm">
										<span className="font-medium">{label}</span>
										<select
											className={select}
											value={pacing[key]}
											onChange={(event) =>
												set({ [key]: event.target.value } as Partial<Pacing>)
											}
										>
											{options.map((option) => (
												<option key={option}>{option}</option>
											))}
										</select>
									</label>
								))}
								<div className="space-y-2 sm:col-span-2">
									<span className="font-medium text-sm">
										Shot mix (%) · total {mixTotal}%
									</span>
									<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
										{MIX_FIELDS.map(([key, label]) => (
											<TextField
												key={key}
												label={label}
												type="number"
												value={pacing.shotMix[key]}
												error={
													mixTotal !== 100 && key === "cards"
														? "Must add up to 100%"
														: undefined
												}
												onChange={(value) =>
													set({
														shotMix: {
															...pacing.shotMix,
															[key]: Number(value),
														},
													})
												}
											/>
										))}
									</div>
								</div>
							</div>
						)}
					</div>
				);
			})}
		</div>
	);
}

const EDITING_NUMBERS = [
	["emphasisPer10s", "Emphasis and zoom punches per 10 s"],
	["soundsPer10s", "Sounds per 10 s"],
	["stillLimitSeconds", "Longest still picture (seconds)"],
	["soundGainDb", "Sound level (dB under the voice)"],
	["musicGainDb", "Music level (dB under the voice)"],
] as const;

/** Per style: how the Editor edits its videos (plan 29 · E3). */
function EditingEditor({
	styles,
	onChange,
}: {
	styles: Guideline["styles"];
	onChange: (index: number, editing: EditStyle | undefined) => void;
}) {
	const select = "h-9 rounded-md border bg-input px-3";
	return (
		<div className="space-y-4">
			<div>
				<h3 className="font-medium">Editing</h3>
				<p className="text-muted-foreground text-sm">
					How the Editor edits this style's shorts: captions, how many emphasis
					edits and sounds, the transition between scenes and the longest still
					picture. Pick a starter, then adjust.
				</p>
			</div>
			{styles.map((style, index) => {
				const editing = style.editing;
				const set = (next: Partial<EditStyle>) =>
					editing && onChange(index, { ...editing, ...next, preset: "custom" });
				return (
					<div key={style.id} className="space-y-3 rounded-md border p-3">
						<label className="flex flex-col gap-1 text-sm">
							<span className="font-medium">
								{style.name || style.id} · editing starter
							</span>
							<select
								className={select}
								value={editing?.preset ?? ""}
								onChange={(event) => {
									const id = event.target.value;
									if (!id) onChange(index, undefined);
									else if (id !== "custom")
										onChange(
											index,
											structuredClone(
												EDIT_STYLE_PRESETS[
													id as keyof typeof EDIT_STYLE_PRESETS
												].values,
											),
										);
								}}
							>
								<option value="">Not set</option>
								{Object.entries(EDIT_STYLE_PRESETS).map(([id, preset]) => (
									<option key={id} value={id}>
										{preset.name}
									</option>
								))}
								{editing?.preset === "custom" && (
									<option value="custom">Custom (adjusted)</option>
								)}
							</select>
						</label>
						{editing && (
							<div className="grid gap-3 sm:grid-cols-2">
								{(
									[
										[
											"Captions",
											"captions",
											[...editCaptionTreatments, "none"],
										],
										["Between scenes", "sceneTransition", editTransitions],
									] as const
								).map(([label, key, options]) => (
									<label key={key} className="flex flex-col gap-1 text-sm">
										<span className="font-medium">{label}</span>
										<select
											className={select}
											value={editing[key]}
											onChange={(event) =>
												set({
													[key]: event.target.value,
												} as Partial<EditStyle>)
											}
										>
											{options.map((option) => (
												<option key={option}>{option}</option>
											))}
										</select>
									</label>
								))}
								{EDITING_NUMBERS.map(([key, label]) => (
									<TextField
										key={key}
										label={label}
										type="number"
										value={Math.round(editing[key] * 100) / 100}
										onChange={(value) => set({ [key]: Number(value) })}
									/>
								))}
								<fieldset className="space-y-2 sm:col-span-2">
									<legend className="font-medium text-sm">
										Edit kinds it uses
									</legend>
									<div className="flex flex-wrap gap-3 text-sm">
										{editKinds.map((kind) => (
											<label key={kind} className="flex items-center gap-1">
												<input
													type="checkbox"
													checked={editing.kinds.includes(kind)}
													onChange={(event) =>
														set({
															kinds: event.target.checked
																? editKinds.filter(
																		(item) =>
																			item === kind ||
																			editing.kinds.includes(item),
																	)
																: editing.kinds.filter((item) => item !== kind),
														})
													}
												/>
												{kind}
											</label>
										))}
									</div>
								</fieldset>
							</div>
						)}
					</div>
				);
			})}
		</div>
	);
}

function TextField({
	label,
	value,
	onChange,
	required,
	disabled,
	error,
	type = "text",
}: {
	label: string;
	value?: unknown;
	onChange: (value: string) => void;
	required?: boolean;
	disabled?: boolean;
	error?: string;
	type?: string;
}) {
	return (
		<div className="flex flex-col gap-1 text-sm">
			<span className="font-medium">
				{label}
				{required && " *"}
			</span>
			<Input
				aria-label={label}
				type={type}
				disabled={disabled}
				aria-invalid={Boolean(error)}
				value={value == null ? "" : String(value)}
				onChange={(event) => onChange(event.target.value)}
			/>
			{error && <span className="text-destructive text-xs">{error}</span>}
		</div>
	);
}

function ListField({
	label,
	value,
	onChange,
}: {
	label: string;
	value?: string[];
	onChange: (value: string) => void;
}) {
	return (
		<div className="flex flex-col gap-1 text-sm">
			<span className="font-medium">
				{label}
				<span className="text-muted-foreground"> (one per line)</span>
			</span>
			<Textarea
				aria-label={label}
				value={listToText(value)}
				onChange={(event) => onChange(event.target.value)}
			/>
		</div>
	);
}

function Rows({
	title,
	rows,
	empty,
	fields,
	listFields = [],
	onChange,
}: {
	title: string;
	rows: JsonRecord[];
	empty: JsonRecord;
	fields: string[];
	listFields?: string[];
	onChange: (rows: JsonRecord[]) => void;
}) {
	return (
		<div className="space-y-3">
			<div className="flex items-center justify-between">
				<Label>{title}</Label>
				<Button
					variant="outline"
					size="sm"
					onClick={() => onChange([...rows, clone(empty)])}
				>
					<Plus />
					Add
				</Button>
			</div>
			{rows.map((row, index) => (
				<div
					className="rounded-md border p-3"
					key={`${title}-${String(row.id ?? row.name ?? row.word ?? index)}`}
				>
					<div className="grid gap-3 sm:grid-cols-2">
						{fields.map((field) =>
							listFields.includes(field) ? (
								<div
									className="flex flex-col gap-1 text-sm sm:col-span-2"
									key={field}
								>
									<span className="font-medium">{field}</span>
									<Textarea
										aria-label={field}
										value={listToText(row[field])}
										onChange={(event) => {
											const next = clone(rows);
											next[index][field] = textToList(event.target.value);
											onChange(next);
										}}
									/>
								</div>
							) : (
								<TextField
									key={field}
									label={field}
									value={row[field]}
									onChange={(value) => {
										const next = clone(rows);
										next[index][field] = value;
										onChange(next);
									}}
								/>
							),
						)}
					</div>
					<Button
						variant="ghost"
						size="sm"
						className="mt-2 text-destructive"
						onClick={() =>
							onChange(rows.filter((_, rowIndex) => rowIndex !== index))
						}
					>
						<Trash2 />
						Remove
					</Button>
				</div>
			))}
		</div>
	);
}

type GuidelineReference = z.input<typeof guidelineReferenceSchema>;

function OpenArtProject({
	projectId,
	projectName,
	canEdit,
	onChange,
}: {
	projectId?: string;
	projectName?: string;
	canEdit: boolean;
	onChange: (project?: { id: string; name: string }) => void;
}) {
	const [projects, setProjects] = useState<{ id: string; name: string }[]>();
	const [error, setError] = useState<string>();
	const load = async () => {
		setError(undefined);
		try {
			setProjects(
				z
					.object({
						projects: z.array(z.object({ id: z.string(), name: z.string() })),
					})
					.parse(await openArtImage({ action: "image_projects" })).projects,
			);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "Could not load OpenArt projects.",
			);
		}
	};
	return (
		<div className="space-y-2 rounded-md border p-3 text-sm">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div>
					<Label>OpenArt project</Label>
					<p className="text-muted-foreground text-xs">
						{projectId
							? `Uploads, the library and generated images use “${projectName ?? projectId}”.`
							: "Uses your default OpenArt project."}
					</p>
				</div>
				{canEdit && !projects && (
					<Button variant="outline" size="sm" onClick={() => void load()}>
						Choose project
					</Button>
				)}
			</div>
			{projects && (
				<select
					aria-label="OpenArt project"
					className="h-9 w-full rounded-md border bg-input px-3"
					value={projectId ?? ""}
					onChange={(event) =>
						onChange(
							projects.find((project) => project.id === event.target.value),
						)
					}
				>
					<option value="">Default project</option>
					{projects.map((project) => (
						<option key={project.id} value={project.id}>
							{project.name}
						</option>
					))}
				</select>
			)}
			{error && <p className="text-destructive text-xs">{error}</p>}
		</div>
	);
}

function ReferenceImages({
	projectId,
	references,
	characters,
	canEdit,
	onChange,
}: {
	projectId?: string;
	references: GuidelineReference[];
	characters: string[];
	canEdit: boolean;
	onChange: (rows: GuidelineReference[]) => void;
}) {
	const [library, setLibrary] = useState<
		z.infer<typeof imageReferenceSchema>[]
	>([]);
	const [loading, setLoading] = useState(false);
	const [uploading, setUploading] = useState<string>();
	const [error, setError] = useState<string>();
	const nextRole = (rows: GuidelineReference[]) =>
		rows.some((row) => row.role === "character-sheet")
			? ("style-sample" as const)
			: ("character-sheet" as const);
	const upload = async (files: File[]) => {
		setError(undefined);
		let rows = references;
		try {
			for (const [index, file] of files.entries()) {
				if (rows.length >= 20)
					throw new Error("A guideline holds at most 20 references.");
				setUploading(`Uploading ${index + 1} of ${files.length}…`);
				const data = await new Promise<string>((resolve, reject) => {
					const reader = new FileReader();
					reader.onload = () =>
						resolve(String(reader.result).split(",")[1] ?? "");
					reader.onerror = () =>
						reject(new Error(`Could not read ${file.name}.`));
					reader.readAsDataURL(file);
				});
				const { reference } = z
					.object({ reference: imageReferenceSchema })
					.parse(
						await openArtImage({
							action: "image_upload",
							filename: file.name,
							contentType: file.type,
							data,
							...(projectId ? { projectId } : {}),
						}),
					);
				rows = [
					...rows,
					{
						id: reference.id,
						url: reference.url,
						label: reference.label,
						role: nextRole(rows),
					},
				];
				onChange(rows);
			}
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Image upload failed.");
		} finally {
			setUploading(undefined);
		}
	};
	const change = (index: number, patch: Partial<GuidelineReference>) =>
		onChange(
			references.map((row, rowIndex) =>
				rowIndex === index ? { ...row, ...patch } : row,
			),
		);
	const openLibrary = async () => {
		setLoading(true);
		setError(undefined);
		try {
			const data = await openArtImage({
				action: "image_references",
				...(projectId ? { projectId } : {}),
			});
			setLibrary(
				z.object({ references: z.array(imageReferenceSchema) }).parse(data)
					.references,
			);
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: "Could not load the OpenArt library.",
			);
		} finally {
			setLoading(false);
		}
	};
	return (
		<div className="space-y-3">
			<div className="flex items-center justify-between gap-2">
				<div>
					<Label>Reference images</Label>
					<p className="text-muted-foreground text-xs">
						Character sheets and style samples. Uploads go to your OpenArt
						library. Image jobs send every character sheet and style sample,
						named by role.
					</p>
				</div>
				{canEdit && (
					<div className="flex flex-wrap gap-2">
						<Button
							asChild
							variant="outline"
							size="sm"
							disabled={Boolean(uploading) || references.length >= 20}
						>
							<label className="cursor-pointer">
								<Upload />
								{uploading ?? "Upload images"}
								<input
									type="file"
									multiple
									accept="image/png,image/jpeg,image/webp"
									className="sr-only"
									disabled={Boolean(uploading) || references.length >= 20}
									onChange={(event) => {
										const files = [...(event.target.files ?? [])];
										event.target.value = "";
										if (files.length) void upload(files);
									}}
								/>
							</label>
						</Button>
						<Button
							variant="outline"
							size="sm"
							disabled={loading || references.length >= 20}
							onClick={() => void openLibrary()}
						>
							<Plus />
							{loading ? "Loading…" : "Add from OpenArt"}
						</Button>
					</div>
				)}
			</div>
			{error && <p className="text-destructive text-xs">{error}</p>}
			{library.length > 0 && (
				<div className="rounded-md border p-2">
					<div className="mb-2 flex items-center justify-between text-xs">
						<span>Choose an image from your OpenArt uploads</span>
						<Button variant="ghost" size="sm" onClick={() => setLibrary([])}>
							Close
						</Button>
					</div>
					<div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
						{library.map((item) => {
							const added = references.some((row) => row.id === item.id);
							return (
								<button
									key={item.id}
									type="button"
									disabled={added}
									className="rounded border p-1 text-left text-xs disabled:opacity-50"
									onClick={() => {
										onChange([
											...references,
											{
												id: item.id,
												url: item.url,
												label: item.label,
												role: nextRole(references),
											},
										]);
										setLibrary([]);
									}}
								>
									<Image
										unoptimized
										width={320}
										height={180}
										src={item.url}
										alt={item.label}
										className="aspect-video w-full object-contain"
									/>
									<span className="break-all">
										{added ? "Added" : item.label}
									</span>
								</button>
							);
						})}
					</div>
				</div>
			)}
			{references.map((row, index) => (
				<div
					key={row.id}
					className="grid gap-3 rounded-md border p-3 sm:grid-cols-[160px_minmax(0,1fr)]"
				>
					<Image
						unoptimized
						width={320}
						height={180}
						src={row.url}
						alt={row.label}
						className="aspect-video w-full rounded object-contain"
					/>
					<div className="grid gap-3 sm:grid-cols-2">
						<TextField
							label="Label"
							disabled={!canEdit}
							value={row.label}
							onChange={(value) => change(index, { label: value })}
						/>
						<label className="flex flex-col gap-1 text-sm">
							<span className="font-medium">Role</span>
							<select
								className="h-9 rounded-md border bg-input px-3"
								disabled={!canEdit}
								value={row.role ?? "style-sample"}
								onChange={(event) =>
									change(index, {
										role: event.target.value as GuidelineReference["role"],
									})
								}
							>
								{referenceRoles.map((role) => (
									<option key={role}>{role}</option>
								))}
							</select>
						</label>
						<label className="flex flex-col gap-1 text-sm">
							<span className="font-medium">Character</span>
							<select
								className="h-9 rounded-md border bg-input px-3"
								disabled={!canEdit}
								value={row.character ?? ""}
								onChange={(event) =>
									change(index, {
										character: event.target.value || undefined,
									})
								}
							>
								<option value="">None</option>
								{characters.map((name) => (
									<option key={name}>{name}</option>
								))}
							</select>
						</label>
						<TextField
							label="What to copy from it"
							disabled={!canEdit}
							value={row.note}
							onChange={(value) => change(index, { note: value })}
						/>
						{canEdit && (
							<Button
								variant="ghost"
								size="sm"
								className="justify-self-start text-destructive"
								onClick={() =>
									onChange(
										references.filter((_, rowIndex) => rowIndex !== index),
									)
								}
							>
								<Trash2 />
								Remove
							</Button>
						)}
					</div>
				</div>
			))}
		</div>
	);
}

function PaletteSwatches({ palette }: { palette: string[] }) {
	const colours = [
		...new Set(
			palette.flatMap(
				(line) => line.match(/#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/gi) ?? [],
			),
		),
	];
	if (!colours.length) return null;
	return (
		<div className="flex flex-wrap gap-2">
			{colours.map((colour) => (
				<span
					key={colour}
					title={colour}
					className="flex items-center gap-1 rounded border px-2 py-1 text-xs"
				>
					<span
						className="size-4 rounded-sm border"
						style={{ backgroundColor: colour }}
					/>
					{colour}
				</span>
			))}
		</div>
	);
}
