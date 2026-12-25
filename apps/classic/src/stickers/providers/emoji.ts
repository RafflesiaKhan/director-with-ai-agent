import {
	libraryFileUrl,
	loadEmoji,
	searchLibrary,
} from "@/openfilm-library/catalogue";
import type { LibraryEmoji } from "@/openfilm-library/types";
import type { StickerItem, StickerProvider } from "../types";

/** The id carries the checksum, so a recently used emoji shows without the whole list. */
const ID = /^emoji:([0-9a-f]{64}):/;

/** A quarter of the frame's height: easy to see and still clearly an accent. */
export const EMOJI_SCALE = 0.25;

export const emojiStickerId = (item: LibraryEmoji) =>
	`emoji:${item.sha256}:${item.id.slice("emoji/".length)}`;

function toSticker(item: LibraryEmoji): StickerItem {
	return {
		id: emojiStickerId(item),
		provider: "emoji",
		name: item.name,
		previewUrl: libraryFileUrl(item.sha256),
		metadata: {},
	};
}

export async function getEmoji(stickerId: string) {
	const item = (await loadEmoji()).find(
		({ sha256 }) => sha256 === stickerId.match(ID)?.[1],
	);
	if (!item) throw new Error("Unknown emoji.");
	return item;
}

export const emojiProvider: StickerProvider = {
	id: "emoji",
	async search({ query, options }) {
		const matches = searchLibrary(await loadEmoji(), query);
		const items = matches
			.slice(0, options?.limit ?? matches.length)
			.map(toSticker);
		return {
			items,
			total: matches.length,
			hasMore: items.length < matches.length,
		};
	},
	async browse({ options }) {
		const all = await loadEmoji();
		return {
			sections: [
				{
					id: "emoji",
					title: `Emoji · ${all.length.toLocaleString("en")}`,
					items: all.slice(0, options?.limit ?? all.length).map(toSticker),
					layout: "grid",
				},
			],
		};
	},
	resolveUrl({ stickerId }) {
		const sha256 = stickerId.match(ID)?.[1];
		return sha256 ? libraryFileUrl(sha256) : "";
	},
};

export async function createEmojiFile(stickerId: string): Promise<File> {
	const item = await getEmoji(stickerId);
	const response = await fetch(libraryFileUrl(item.sha256), {
		signal: AbortSignal.timeout(30_000),
	});
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error ?? "Could not load the emoji.");
	}
	return new File([await response.blob()], `${item.name}.png`, {
		type: "image/png",
	});
}
