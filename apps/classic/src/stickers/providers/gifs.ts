import { providerFetch } from "@/settings/browser-keys";
import { type GifItem, gifResultSchema, isKlipyMediaUrl } from "@/gifs/klipy";
import type { StickerItem, StickerProvider } from "../types";

export const MAX_GIF_BYTES = 25 * 1024 * 1024;
const loaded = new Map<string, GifItem>();

async function fetchGifs(query: string) {
	const response = await providerFetch(
		`/api/gifs/search?${new URLSearchParams({ query, page: "1" })}`,
		"klipy",
		{ signal: AbortSignal.timeout(20000) },
	);
	const data = await response.json();
	if (!response.ok)
		throw new Error(
			typeof data?.error === "string" ? data.error : "GIF search failed.",
		);
	const result = gifResultSchema.parse(data);
	for (const item of result.items) loaded.set(`gifs:${item.slug}`, item);
	return result;
}

function toSticker(item: GifItem): StickerItem {
	return {
		id: `gifs:${item.slug}`,
		provider: "gifs",
		name: item.title,
		previewUrl: item.previewUrl,
		metadata: { width: item.width, height: item.height },
	};
}

export function getLoadedGif(stickerId: string) {
	const item = loaded.get(stickerId);
	if (!item) throw new Error("This GIF is no longer loaded. Search again.");
	return item;
}

export function resetLoadedGifs() {
	loaded.clear();
}

export const gifsProvider: StickerProvider = {
	id: "gifs",
	async search({ query, options }) {
		const result = await fetchGifs(query.trim());
		const items = result.items
			.slice(0, options?.limit ?? result.items.length)
			.map(toSticker);
		return {
			items,
			total: result.items.length,
			hasMore: result.hasMore || items.length < result.items.length,
		};
	},
	async browse({ options }) {
		const result = await fetchGifs("");
		return {
			sections: [
				{
					id: "gifs-trending",
					title: "Trending GIFs",
					items: result.items
						.slice(0, options?.limit ?? result.items.length)
						.map(toSticker),
					layout: "grid" as const,
				},
			],
		};
	},
	resolveUrl({ stickerId }) {
		return getLoadedGif(stickerId).previewUrl;
	},
};

export async function createGifVideoFile(stickerId: string): Promise<File> {
	const item = getLoadedGif(stickerId);
	if (!isKlipyMediaUrl(item.mp4Url)) throw new Error("Unsupported GIF host.");
	const response = await fetch(item.mp4Url, {
		signal: AbortSignal.timeout(30000),
	});
	if (!response.ok)
		throw new Error("Could not download this GIF. Please retry.");
	if (
		response.headers.get("content-type")?.split(";")[0].trim() !== "video/mp4"
	)
		throw new Error("KLIPY returned an unsupported file type.");
	if (Number(response.headers.get("content-length")) > MAX_GIF_BYTES)
		throw new Error("This GIF is larger than 25 MB.");
	const bytes = await response.arrayBuffer();
	if (bytes.byteLength > MAX_GIF_BYTES || bytes.byteLength < 8)
		throw new Error("This GIF file is invalid.");
	const name = item.title.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "");
	return new File([bytes], `${name.slice(0, 80) || "gif"}.mp4`, {
		type: "video/mp4",
	});
}
