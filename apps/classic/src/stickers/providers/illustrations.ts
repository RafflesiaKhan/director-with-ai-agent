import catalog from "../illustrations.json";
import type { StickerItem, StickerProvider } from "../types";

export const ILLUSTRATION_COLLECTIONS = {
	"open-peeps": {
		name: "Open Peeps",
		url: "https://www.openpeeps.com/",
		license: "CC0 1.0",
		licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	humaaans: {
		name: "Humaaans",
		url: "https://github.com/Calinou/humaaans/tree/818f184343b884123e08e531ffd62c5b2f9ffef4",
		license: "CC BY 4.0",
		licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
	},
} as const;
export const ILLUSTRATIONS = catalog;
export function getIllustration(stickerId: string) {
	const item = catalog.find((item) => `illustrations:${item.id}` === stickerId);
	if (!item) throw new Error("Unknown local illustration.");
	return item;
}
export function illustrationDetails(stickerId: string) {
	const item = getIllustration(stickerId);
	return ILLUSTRATION_COLLECTIONS[
		item.collection as keyof typeof ILLUSTRATION_COLLECTIONS
	];
}
function toSticker(item: (typeof catalog)[number]): StickerItem {
	return {
		id: `illustrations:${item.id}`,
		provider: "illustrations",
		name: item.name,
		previewUrl: item.file,
		metadata: { collection: item.collection, group: item.group },
	};
}
export const illustrationsProvider: StickerProvider = {
	id: "illustrations",
	async search({ query, options }) {
		const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
		const matches = catalog.filter((item) => {
			const details =
				ILLUSTRATION_COLLECTIONS[
					item.collection as keyof typeof ILLUSTRATION_COLLECTIONS
				];
			const text =
				`${details.name} ${item.name} ${item.group} people person illustration Pablo Stanley`.toLowerCase();
			return words.every((word) => text.includes(word));
		});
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
		return {
			sections: Object.entries(ILLUSTRATION_COLLECTIONS).map(
				([id, details]) => {
					const items = catalog.filter((item) => item.collection === id);
					return {
						id: `illustrations-${id}`,
						title: `${details.name} · ${items.length}`,
						items: items
							.slice(0, options?.limit ?? items.length)
							.map(toSticker),
						layout: "grid" as const,
					};
				},
			),
		};
	},
	resolveUrl({ stickerId }) {
		return getIllustration(stickerId).file;
	},
};
export async function createIllustrationFile(stickerId: string): Promise<File> {
	const item = getIllustration(stickerId);
	const response = await fetch(item.file, {
		signal: AbortSignal.timeout(10000),
	});
	if (!response.ok)
		throw new Error("Could not load this local illustration. Please retry.");
	const bytes = new Uint8Array(await response.arrayBuffer());
	if (
		bytes.length > 5000000 ||
		bytes.length < 8 ||
		![137, 80, 78, 71, 13, 10, 26, 10].every(
			(byte, index) => bytes[index] === byte,
		)
	)
		throw new Error("The illustration file is invalid.");
	return new File([bytes], `${item.id.replaceAll(":", "-")}.png`, {
		type: "image/png",
	});
}
