import { getMotionGraphic, motionGraphics } from "@/motion-graphics/catalogue";
import {
	libraryPosterUrl,
	searchLibrary,
	visualsOf,
} from "@/openfilm-library/catalogue";
import type { LibraryPage } from "@/openfilm-library/types";
import type { StickerItem, StickerProvider } from "../types";
function item(asset: (typeof motionGraphics)[number]): StickerItem {
	return {
		id: `motion-graphics:${asset.id}`,
		provider: "motion-graphics",
		name: asset.name,
		previewUrl: asset.poster,
		metadata: {},
	};
}
const PREFIX = "motion-graphics:";
const animatedStickers = visualsOf("sticker");
function libraryItem(page: LibraryPage): StickerItem {
	return {
		id: `${PREFIX}${page.id}`,
		provider: "motion-graphics",
		name: page.name,
		previewUrl: libraryPosterUrl(page.id),
		metadata: {},
	};
}
/** The library sticker behind an id, or undefined for one of our own motion graphics. */
export function getAnimatedSticker(stickerId: string) {
	return animatedStickers.find(({ id }) => `${PREFIX}${id}` === stickerId);
}

export const motionGraphicsProvider: StickerProvider = {
	id: "motion-graphics",
	async search({ query, options }) {
		const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
		const matches = motionGraphics.filter((asset) =>
			words.every((word) =>
				`${asset.name} ${asset.keywords}`.toLowerCase().includes(word),
			),
		);
		const all = [
			...matches.map(item),
			...searchLibrary(animatedStickers, query).map(libraryItem),
		];
		const items = all.slice(0, options?.limit ?? all.length);
		return {
			items,
			total: all.length,
			hasMore: items.length < all.length,
		};
	},
	async browse() {
		return {
			sections: [
				{
					id: "motion-graphics",
					title: "Transparent motion graphics",
					layout: "grid",
					items: [
						...motionGraphics.map(item),
						...animatedStickers.map(libraryItem),
					],
				},
			],
		};
	},
	resolveUrl({ stickerId }) {
		const sticker = getAnimatedSticker(stickerId);
		return sticker
			? libraryPosterUrl(sticker.id)
			: (getMotionGraphic(stickerId)?.poster ?? "");
	},
};
