import {
	libraryVisuals,
	loadAudio,
	loadEmoji,
	searchLibrary,
} from "./catalogue";
import type { LibraryItem, LibraryPage } from "./types";

export const LIBRARY_KINDS = [
	"sound",
	"music",
	"emoji",
	"sticker",
	"title",
	"text-style",
	"text-motion",
	"clip-motion",
	"move",
	"transition",
	"overlay",
	"filter",
] as const satisfies LibraryItem["kind"][];
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

const RESULTS = 12;

async function itemsOf(kind: LibraryKind): Promise<LibraryItem[]> {
	if (kind === "sound" || kind === "music") return loadAudio(kind);
	if (kind === "emoji") return loadEmoji();
	return libraryVisuals.filter((item) => item.kind === kind);
}

/** What the Director sees of an item: enough to choose it, and what it may change. */
function describe(item: LibraryItem) {
	return {
		itemId: item.id,
		name: item.name,
		tags: item.tags.slice(0, 8),
		license: item.license,
		...("about" in item && { about: item.about }),
		...("seconds" in item && { seconds: item.seconds }),
		...("slot" in item && { when: item.slot }),
		...("energy" in item && { energy: item.energy }),
		...("bpm" in item && { bpm: item.bpm }),
		...("texts" in item && {
			texts: item.texts.map(({ name, text }) => ({ name, text })),
		}),
	};
}

export async function searchLibraryItems({
	kind,
	query,
	maxSeconds,
}: {
	kind: LibraryKind;
	query: string;
	maxSeconds: number | null;
}) {
	const fits = (await itemsOf(kind)).filter(
		(item) =>
			maxSeconds === null || !("seconds" in item) || item.seconds <= maxSeconds,
	);
	const found = searchLibrary(fits, query);
	return {
		kind,
		items: found.slice(0, RESULTS).map(describe),
		total: found.length,
		note: "Built-in library. Only a returned itemId can be added. Nobody has listened to or watched these for you: they are described by name, tags and length.",
	};
}

export async function findLibraryItem(
	id: string,
): Promise<LibraryItem | undefined> {
	const own = (items: LibraryItem[]) => items.find((item) => item.id === id);
	return (
		own(libraryVisuals) ??
		own(await loadAudio("sound")) ??
		own(await loadAudio("music")) ??
		own(await loadEmoji())
	);
}

/** New words for a page, given by the name each has in the search result. */
export function pageTexts(
	{ texts }: Pick<LibraryPage, "texts">,
	words: { name: string; text: string }[],
): Record<string, string> {
	return Object.fromEntries(
		words.map(({ name, text }) => {
			const target = texts.find((item) => item.name === name);
			if (!target)
				throw new Error(
					`This item has no words called “${name}”. It has: ${texts.map((item) => item.name).join(", ") || "none"}.`,
				);
			return [target.at, text];
		}),
	);
}
