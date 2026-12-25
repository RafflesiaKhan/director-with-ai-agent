"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import {
	InformationCircleIcon,
	PauseIcon,
	PlayIcon,
	PlusSignIcon,
	Search01Icon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useEditor } from "@/editor/use-editor";
import { useAddExtensionMedia } from "@/media/use-add-extension-media";
import { startersFirst } from "@/openfilm-library/audio-groups";
import {
	libraryFileUrl,
	librarySource,
	loadAudio,
	searchLibrary,
} from "@/openfilm-library/catalogue";
import { fetchLibraryAudio } from "@/openfilm-library/fetch-audio";
import type { LibraryAudio } from "@/openfilm-library/types";
import {
	musicFileUrl,
	musicResultSchema,
	type MusicItem,
	type MusicResult,
} from "../types";

const PAGE = 12;
const MOODS = [
	"Calm",
	"Upbeat",
	"Cinematic",
	"Piano",
	"Ambient",
	"Acoustic",
	"Happy",
	"Corporate",
	"Tense",
	"Emotional",
	"Lofi",
	"Electronic",
];
/** Moods our own tracks are tagged with another word for. */
const TRACK_WORDS: Record<string, string> = { upbeat: "uplifting" };
const SOURCES: { id: MusicItem["provider"]; name: string }[] = [
	{ id: "openverse", name: "Openverse" },
	{ id: "wikimedia", name: "Wikimedia" },
];

function formatDuration(seconds?: number) {
	if (!seconds) return "";
	const total = Math.round(seconds);
	return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

function key(item: Pick<MusicItem, "provider" | "id">) {
	return `${item.provider}:${item.id}`;
}

export function MusicView() {
	const [provider, setProvider] = useState<MusicItem["provider"]>("openverse");
	const [query, setQuery] = useState("");
	const [result, setResult] = useState<MusicResult | null>(null);
	const [page, setPage] = useState(0);
	const [busy, setBusy] = useState(false);
	const [adding, setAdding] = useState<string | null>(null);
	const [playing, setPlaying] = useState<string | null>(null);
	const [error, setError] = useState("");
	const [library, setLibrary] = useState<LibraryAudio[]>([]);
	const [count, setCount] = useState(PAGE);
	const controller = useRef<AbortController | null>(null);
	const audio = useRef<HTMLAudioElement | null>(null);
	const addFiles = useAddExtensionMedia();
	const assets = useEditor((editor) => editor.media.getAssets());
	const credits = assets.filter((item) => item.source?.attribution);
	const words = query.trim();
	const tracks = searchLibrary(
		library,
		TRACK_WORDS[words.toLowerCase()] ?? words,
	);
	useEffect(() => {
		let active = true;
		loadAudio("music").then(
			(loaded) => active && setLibrary(startersFirst(loaded)),
			() => toast.error("Could not open the list of music."),
		);
		return () => {
			active = false;
			controller.current?.abort();
			audio.current?.pause();
		};
	}, []);
	function stop() {
		audio.current?.pause();
		setPlaying(null);
	}
	function reset() {
		controller.current?.abort();
		stop();
		setBusy(false);
		setResult(null);
		setPage(0);
		setCount(PAGE);
		setError("");
	}
	async function search(nextPage = 1, input = { provider, query }) {
		if (!input.query.trim()) return;
		controller.current?.abort();
		const active = new AbortController();
		controller.current = active;
		setBusy(true);
		setError("");
		try {
			const response = await fetch(
				`/api/music/search?${new URLSearchParams({ ...input, page: String(nextPage) })}`,
				{ signal: active.signal },
			);
			const data = await response.json();
			if (!response.ok) throw new Error(data.error ?? "Music search failed.");
			const next = musicResultSchema.parse(data);
			if (active.signal.aborted) return;
			setResult((previous) => ({
				...next,
				items:
					nextPage === 1
						? next.items
						: [
								...new Map(
									[...(previous?.items ?? []), ...next.items].map((item) => [
										key(item),
										item,
									]),
								).values(),
							],
			}));
			setPage(nextPage);
		} catch (cause) {
			if (!active.signal.aborted)
				setError(
					cause instanceof Error ? cause.message : "Music search failed.",
				);
		} finally {
			if (!active.signal.aborted) setBusy(false);
		}
	}
	function togglePreview(id: string, url: string) {
		const player = audio.current;
		if (!player) return;
		if (playing === id) {
			stop();
			return;
		}
		player.src = url;
		setPlaying(id);
		player.play().catch(() => {
			setPlaying(null);
			setError("Preview unavailable. Try another track.");
		});
	}
	async function addTrack(item: LibraryAudio) {
		setAdding(item.id);
		setError("");
		try {
			await addFiles(
				async () => [await fetchLibraryAudio(item)],
				librarySource(item),
			);
			toast.success("Music added to timeline.");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Could not add music.");
		} finally {
			setAdding(null);
		}
	}
	async function add(item: MusicItem) {
		setAdding(key(item));
		setError("");
		try {
			await addFiles(
				async () => {
					const response = await fetch(musicFileUrl(item), {
						signal: AbortSignal.timeout(60000),
					});
					if (!response.ok) throw new Error(await response.text());
					const blob = await response.blob();
					const ext =
						blob.type.includes("mpeg") || blob.type.includes("mp3")
							? "mp3"
							: blob.type.includes("wav")
								? "wav"
								: blob.type.includes("flac")
									? "flac"
									: blob.type.includes("mp4")
										? "m4a"
										: "ogg";
					return [
						new File(
							[blob],
							`${item.title.replace(/[/\\:*?"<>|]/g, "_").slice(0, 120)}.${ext}`,
							{
								type: blob.type === "application/ogg" ? "audio/ogg" : blob.type,
							},
						),
					];
				},
				{
					provider:
						item.provider === "openverse" ? "Openverse" : "Wikimedia Commons",
					assetId: item.id,
					url: item.url,
					license: item.license,
					licenseUrl: item.licenseUrl,
					creator: item.creator,
					attribution: item.attribution,
				},
			);
			toast.success("Music added to timeline; attribution saved.");
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Could not add music.");
		} finally {
			setAdding(null);
		}
	}
	async function copy(text: string) {
		try {
			await navigator.clipboard.writeText(text);
			toast.success(
				"Credits copied. Note any edits and include credits when publishing.",
			);
		} catch {
			setError(
				"Clipboard unavailable. Select and copy the displayed credit text.",
			);
		}
	}
	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto">
			{/* biome-ignore lint/a11y/useMediaCaption: music previews have no spoken content */}
			<audio
				ref={audio}
				onEnded={() => setPlaying(null)}
				onError={() => {
					if (!audio.current?.getAttribute("src")) return;
					setPlaying(null);
					setError("Preview unavailable. Try another track.");
				}}
				className="hidden"
			/>
			<form
				className="space-y-2"
				onSubmit={(event) => {
					event.preventDefault();
					void search();
				}}
			>
				<div className="relative">
					<HugeiconsIcon
						icon={Search01Icon}
						className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
					/>
					<Input
						aria-label="Search music"
						placeholder="Search music"
						className="h-10 rounded-full pl-9"
						value={query}
						maxLength={100}
						onChange={(event) => {
							reset();
							setQuery(event.target.value);
						}}
					/>
				</div>
			</form>
			<div className="flex flex-wrap gap-2">
				{MOODS.map((mood) => (
					<Button
						key={mood}
						variant="outline"
						size="sm"
						className="rounded-full"
						aria-pressed={query === mood}
						onClick={() => {
							reset();
							setQuery(mood);
							void search(1, { provider, query: mood });
						}}
					>
						{mood}
					</Button>
				))}
			</div>
			{error && (
				<div role="alert" className="space-y-2 rounded-lg border p-3 text-sm">
					<p>{error}</p>
					<Button
						variant="outline"
						size="sm"
						onClick={() => void search(Math.max(page, 1))}
					>
						Try again
					</Button>
				</div>
			)}
			<section className="space-y-1" aria-label="Music">
				<p role="status" className="pb-1 text-xs text-muted-foreground">
					{tracks.length.toLocaleString("en")}{" "}
					{tracks.length === 1 ? "track" : "tracks"}
				</p>
				<ul className="space-y-1">
					{tracks.slice(0, count).map((item) => (
						<MusicRow
							key={item.id}
							title={item.name}
							about={item.tags.slice(0, 4).join(", ")}
							seconds={item.seconds}
							isPlaying={playing === item.id}
							isAdding={adding === item.id}
							disabled={adding !== null}
							onPlay={() => togglePreview(item.id, libraryFileUrl(item.sha256))}
							onAdd={() => void addTrack(item)}
						/>
					))}
				</ul>
				{tracks.length > count && (
					<Button
						variant="outline"
						size="sm"
						className="mt-2 w-full"
						onClick={() => setCount((value) => value + PAGE)}
					>
						Show more
					</Button>
				)}
			</section>
			{words && (
				<section className="flex flex-col gap-3" aria-label="Music on the web">
					<h3 className="text-sm font-semibold">More from the web</h3>
					<fieldset className="relative flex gap-1 rounded-lg bg-muted/40 p-1">
						<legend className="sr-only">Music source</legend>
						{SOURCES.map((source) => (
							<Button
								key={source.id}
								type="button"
								variant={provider === source.id ? "secondary" : "ghost"}
								size="sm"
								className="h-8 flex-1"
								aria-pressed={provider === source.id}
								onClick={() => {
									if (provider === source.id) return;
									reset();
									setProvider(source.id);
									void search(1, { provider: source.id, query });
								}}
							>
								{source.name}
							</Button>
						))}
					</fieldset>
					{!result && !busy && !error && (
						<Button
							variant="outline"
							size="sm"
							className="w-full"
							onClick={() => void search()}
						>
							Search the web for “{words}”
						</Button>
					)}
					{busy && !result && (
						<p role="status" className="text-xs text-muted-foreground">
							Searching…
						</p>
					)}
					{result && (
						<section className="space-y-1" aria-label="Music results">
							<p role="status" className="pb-1 text-xs text-muted-foreground">
								{result.items.length
									? `${result.items.length} tracks. Unsupported licences are hidden.`
									: "No tracks with a supported licence. Try another search or source."}
							</p>
							<ul className="space-y-1">
								{result.items.map((item) => (
									<MusicRow
										key={key(item)}
										title={item.title}
										about={`${item.creator} · ${item.license}`}
										seconds={item.duration}
										credit={item}
										isPlaying={playing === key(item)}
										isAdding={adding === key(item)}
										disabled={adding !== null}
										onPlay={() => togglePreview(key(item), musicFileUrl(item))}
										onAdd={() => void add(item)}
										onCopy={() => void copy(item.attribution)}
									/>
								))}
							</ul>
							{result.hasMore && (
								<Button
									variant="outline"
									size="sm"
									className="mt-2 w-full"
									disabled={busy}
									onClick={() => void search(page + 1)}
								>
									{busy ? "Loading…" : "Load more"}
								</Button>
							)}
						</section>
					)}
					<p className="text-xs text-muted-foreground">
						{provider === "openverse" ? (
							<>
								<a
									href="https://openverse.org"
									target="_blank"
									rel="noreferrer"
									className="underline"
								>
									Made with Openverse
								</a>{" "}
								· Not endorsed or certified by Openverse.
							</>
						) : (
							<a
								href="https://commons.wikimedia.org"
								target="_blank"
								rel="noreferrer"
								className="underline"
							>
								From Wikimedia Commons
							</a>
						)}{" "}
						ShareAlike music can require sharing the video under compatible
						terms.
					</p>
				</section>
			)}
			<details className="space-y-2 rounded-lg border p-2 text-xs">
				<summary className="cursor-pointer">
					Project credits ({credits.length})
				</summary>
				<p>
					Saved with project media. Credits are not burned into the video. Add
					any changes made to the music when publishing.
				</p>
				{credits.map((item) => (
					<p key={item.id} className="mt-2 break-words select-text">
						{item.source?.attribution}
					</p>
				))}
				<Button
					variant="outline"
					size="sm"
					disabled={!credits.length}
					onClick={() =>
						void copy(
							credits.map((item) => item.source?.attribution).join("\n\n"),
						)
					}
				>
					Copy project credits
				</Button>
			</details>
		</div>
	);
}

function MusicRow({
	title,
	about,
	seconds,
	credit,
	isPlaying,
	isAdding,
	disabled,
	onPlay,
	onAdd,
	onCopy,
}: {
	title: string;
	about: string;
	seconds?: number;
	/** Only for music that must be credited. */
	credit?: MusicItem;
	isPlaying: boolean;
	isAdding: boolean;
	disabled: boolean;
	onPlay: () => void;
	onAdd: () => void;
	onCopy?: () => void;
}) {
	return (
		<li className="group rounded-lg p-1 hover:bg-accent/60">
			<div className="flex items-center gap-3">
				<button
					type="button"
					aria-label={`${isPlaying ? "Pause" : "Play"} ${title}`}
					aria-pressed={isPlaying}
					className="bg-accent relative flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-md"
					onClick={onPlay}
				>
					<span className="from-primary/25 absolute inset-0 bg-gradient-to-br to-transparent" />
					<HugeiconsIcon
						icon={isPlaying ? PauseIcon : PlayIcon}
						className="relative size-5"
					/>
				</button>
				<div className="min-w-0 flex-1">
					<p className="truncate text-sm font-medium" title={title}>
						{title}
					</p>
					<p className="truncate text-xs text-muted-foreground">{about}</p>
				</div>
				<span className="shrink-0 text-xs tabular-nums text-muted-foreground">
					{formatDuration(seconds)}
				</span>
				<Button
					variant="text"
					size="icon"
					className="text-muted-foreground hover:text-foreground w-auto"
					aria-label={`Add ${title} to timeline`}
					title="Add to timeline"
					disabled={disabled}
					onClick={onAdd}
				>
					{isAdding ? (
						<span className="text-xs">Adding…</span>
					) : (
						<HugeiconsIcon icon={PlusSignIcon} />
					)}
				</Button>
			</div>
			{credit && (
				<details className="pl-14 text-xs">
					<summary className="flex cursor-pointer list-none items-center gap-1 text-muted-foreground hover:text-foreground">
						<HugeiconsIcon icon={InformationCircleIcon} className="size-3.5" />
						Credit & licence
					</summary>
					<p className="mt-1 break-words select-text">{credit.attribution}</p>
					<div className="mt-1 flex flex-wrap items-center gap-3">
						<a
							href={credit.url}
							target="_blank"
							rel="noreferrer"
							className="underline"
						>
							Source
						</a>
						<a
							href={credit.licenseUrl}
							target="_blank"
							rel="noreferrer"
							className="underline"
						>
							Licence terms
						</a>
						<Button
							variant="ghost"
							size="sm"
							className="h-6 px-2"
							onClick={onCopy}
						>
							Copy credit
						</Button>
					</div>
				</details>
			)}
		</li>
	);
}
