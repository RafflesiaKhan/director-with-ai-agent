import visualData from "./data/visuals.json";
import type {
	LibraryAudio,
	LibraryEmoji,
	LibraryItem,
	LibraryVisual,
} from "./types";
import { LICENSE_URLS } from "./types";

export const LIBRARY_NAME = "OpenFilm";
export const LIBRARY_URL = "https://openfilm.dev";

export const libraryVisuals = visualData as unknown as LibraryVisual[];

type VisualKind = LibraryVisual["kind"];
export function visualsOf<K extends VisualKind>(kind: K) {
	return libraryVisuals.filter(
		(item): item is LibraryVisual & { kind: K } => item.kind === kind,
	);
}
export function findVisual<K extends VisualKind>(kind: K, id: string) {
	return visualsOf(kind).find((item) => item.id === id);
}

type Row = [string, string, string, ...(string | number)[]];
const toAudio =
	(kind: LibraryAudio["kind"]) =>
	([id, name, tags, seconds, sha256, extension, loop, energy, bpm]: Row) =>
		({
			kind,
			id,
			name,
			tags: tags ? tags.split(" ") : [],
			license: "CC0-1.0",
			sha256: String(sha256),
			extension: String(extension),
			seconds: Number(seconds),
			loop: loop === 1,
			...(energy ? { energy: Number(energy) } : {}),
			...(bpm ? { bpm: Number(bpm) } : {}),
		}) satisfies LibraryAudio;

// Thousands of rows, so they load the first time their panel opens.
const audioCache: Partial<Record<LibraryAudio["kind"], LibraryAudio[]>> = {};
export async function loadAudio(
	kind: LibraryAudio["kind"],
): Promise<LibraryAudio[]> {
	const cached = audioCache[kind];
	if (cached) return cached;
	const rows =
		kind === "sound"
			? (await import("./data/sounds.json")).default
			: (await import("./data/music.json")).default;
	const items = (rows as unknown as Row[]).map(toAudio(kind));
	audioCache[kind] = items;
	return items;
}

let emojiCache: LibraryEmoji[] | null = null;
export async function loadEmoji(): Promise<LibraryEmoji[]> {
	emojiCache ??= (
		(await import("./data/emoji.json")).default as unknown as Row[]
	).map(([id, name, tags, sha256]) => ({
		kind: "emoji",
		id,
		name,
		tags: tags ? tags.split(" ") : [],
		license: "MIT",
		sha256: String(sha256),
	}));
	return emojiCache;
}

/** Items whose name or tags hold every word; names that start with the words come first. */
export function searchLibrary<T extends Pick<LibraryItem, "name" | "tags">>(
	items: T[],
	query: string,
): T[] {
	const wanted = query.toLowerCase().trim();
	if (!wanted) return items;
	const words = wanted.split(/\s+/);
	const matches = items.filter((item) => {
		const text = `${item.name} ${item.tags.join(" ")}`.toLowerCase();
		return words.every((word) => text.includes(word));
	});
	const rank = (item: T) => {
		const name = item.name.toLowerCase();
		return name === wanted
			? 0
			: name.startsWith(wanted)
				? 1
				: name.includes(wanted)
					? 2
					: 3;
	};
	return matches
		.map((item, index) => ({ item, index, rank: rank(item) }))
		.sort((a, b) => a.rank - b.rank || a.index - b.index)
		.map(({ item }) => item);
}

/** Our own server's copy: downloaded once, checked, then kept in the workspace. */
export const libraryFileUrl = (sha256: string) =>
	`/api/openfilm-library/file?sha256=${sha256}`;
export const libraryPosterUrl = (id: string) =>
	`/openfilm/${id.replace("/", "-")}.jpg`;

/** What a project remembers about an item it uses. */
export function librarySource(
	item: Pick<LibraryItem, "id" | "name" | "license" | "kind">,
	assetId = item.id,
) {
	return {
		provider: LIBRARY_NAME,
		assetId,
		url: LIBRARY_URL,
		license: item.license,
		licenseUrl: LICENSE_URLS[item.license],
		creator: item.kind === "emoji" ? "Microsoft" : "OpenFilm",
		// Only the emoji ask for a credit; the rest are CC0.
		...(item.kind === "emoji" && {
			attribution: "Fluent Emoji © Microsoft Corporation, MIT License",
		}),
	};
}
