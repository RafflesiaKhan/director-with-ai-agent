import { z } from "zod";

export const stockProviderSchema = z.enum(["pexels", "pixabay", "openverse"]);
export const stockRequestSchema = z.object({
	provider: stockProviderSchema,
	kind: z.enum(["photo", "video"]),
	query: z.string().trim().max(100),
	page: z.number().int().min(1).max(100),
	orientation: z.enum(["all", "landscape", "portrait"]),
	backgrounds: z.boolean().optional(),
});
export type StockRequest = z.infer<typeof stockRequestSchema>;
export const STOCK_PROVIDERS = {
	pexels: {
		name: "Pexels",
		url: "https://www.pexels.com",
		keyUrl: "https://www.pexels.com/api/",
		licenseUrl: "https://www.pexels.com/license/",
	},
	pixabay: {
		name: "Pixabay",
		url: "https://pixabay.com",
		keyUrl: "https://pixabay.com/api/docs/",
		licenseUrl: "https://pixabay.com/service/license-summary/",
	},
	openverse: {
		name: "Openverse",
		url: "https://openverse.org",
		keyUrl: "https://api.openverse.org",
		licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
};
/** Openverse needs no API key; the other providers do. */
export function stockProviderNeedsKey(
	provider: StockRequest["provider"],
): provider is "pexels" | "pixabay" {
	return provider !== "openverse";
}

export function isStockMediaUrl(value: string): boolean {
	try {
		const u = new URL(value);
		if (u.protocol !== "https:" || u.username || u.password || u.port)
			return false;
		return (
			(u.hostname === "images.pexels.com" &&
				/^\/(photos|videos)\//.test(u.pathname)) ||
			(u.hostname === "videos.pexels.com" &&
				u.pathname.startsWith("/video-files/")) ||
			(u.hostname === "static-videos.pexels.com" &&
				u.pathname.startsWith("/videos/")) ||
			(u.hostname === "cdn.pixabay.com" &&
				/^\/(photo|video)\//.test(u.pathname)) ||
			(u.hostname === "pixabay.com" && u.pathname.startsWith("/get/")) ||
			(u.hostname === "player.vimeo.com" &&
				u.pathname.startsWith("/external/")) ||
			u.hostname.endsWith(".vimeocdn.com") ||
			u.hostname === "vod-progressive.akamaized.net" ||
			(u.hostname === "api.openverse.org" &&
				/^\/v1\/images\/[0-9a-f-]{36}\/thumb\/$/.test(u.pathname)) ||
			u.hostname === "images.rawpixel.com" ||
			u.hostname === "live.staticflickr.com" ||
			(u.hostname === "upload.wikimedia.org" &&
				u.pathname.startsWith("/wikipedia/commons/"))
		);
	} catch {
		return false;
	}
}
const mediaUrl = z
	.string()
	.refine(isStockMediaUrl, "Unsupported stock media URL");
export const stockItemSchema = z.object({
	id: z.string(),
	provider: stockProviderSchema,
	kind: z.enum(["photo", "video"]),
	title: z.string(),
	previewUrl: mediaUrl,
	downloadUrl: mediaUrl,
	creator: z.string(),
	sourceUrl: z
		.string()
		.url()
		.refine((value) => {
			const u = new URL(value);
			return (
				u.protocol === "https:" &&
				!u.username &&
				!u.password &&
				!u.port &&
				[
					"www.pexels.com",
					"pexels.com",
					"pixabay.com",
					"www.rawpixel.com",
					"rawpixel.com",
					"www.flickr.com",
					"flickr.com",
					"commons.wikimedia.org",
				].includes(u.hostname)
			);
		}),
	width: z.number().positive(),
	height: z.number().positive(),
	duration: z.number().nonnegative().optional(),
	license: z.string().optional(),
	licenseUrl: z.string().url().optional(),
});
export type StockItem = z.infer<typeof stockItemSchema>;
export const stockResultSchema = z.object({
	items: z.array(stockItemSchema).max(24),
	total: z.number().int().nonnegative(),
	hasMore: z.boolean(),
});
export type StockResult = z.infer<typeof stockResultSchema>;
