import { z } from "zod";
import {
	isStockMediaUrl,
	stockItemSchema,
	stockResultSchema,
	type StockItem,
	type StockRequest,
	type StockResult,
} from "./types";

const dimension = z.number().positive();
const photo = z.object({
	id: z.number().int().positive(),
	url: z.string(),
	photographer: z.string(),
	alt: z.string().nullish(),
	width: dimension,
	height: dimension,
	src: z.object({ original: z.string(), medium: z.string() }),
});
const videoFile = z.object({
	link: z.string(),
	file_type: z.string(),
	width: dimension.nullable(),
	height: dimension.nullable(),
});
const video = z.object({
	id: z.number().int().positive(),
	url: z.string(),
	image: z.string(),
	duration: z.number().nonnegative(),
	user: z.object({ name: z.string() }),
	video_files: z.array(videoFile),
});
export const OPENVERSE_USER_AGENT = "DirectorWithAIAgent/0.1 (local video editor)";
const OPENVERSE_LICENSES = {
	cc0: {
		name: "CC0 1.0",
		url: "https://creativecommons.org/publicdomain/zero/1.0/",
	},
	pdm: {
		name: "Public Domain Mark 1.0",
		url: "https://creativecommons.org/publicdomain/mark/1.0/",
	},
} as const;
const openverseImage = z.object({
	id: z.string().uuid(),
	title: z.string().nullish(),
	creator: z.string().nullish(),
	foreign_landing_url: z.string(),
	url: z.string(),
	thumbnail: z.string(),
	width: dimension.nullish(),
	height: dimension.nullish(),
	license: z.string(),
	mature: z.boolean().optional(),
});
const pixabayBase = z.object({
	id: z.number().int().positive(),
	pageURL: z.string(),
	tags: z.string(),
	user: z.string(),
});
const pixabayPhoto = pixabayBase.extend({
	webformatURL: z.string(),
	largeImageURL: z.string(),
	imageWidth: dimension,
	imageHeight: dimension,
});
const pixabayVideo = pixabayBase.extend({
	duration: z.number().nonnegative(),
	videos: z.record(
		z.string(),
		z.object({
			url: z.string(),
			width: z.number(),
			height: z.number(),
			thumbnail: z.string().optional(),
		}),
	),
});

function bestVideo(
	files: { url: string; width: number; height: number; thumbnail?: string }[],
) {
	const usable = files
		.filter((f) => f.width > 0 && f.height > 0 && isStockMediaUrl(f.url))
		.sort((a, b) => a.width * a.height - b.width * b.height);
	return (
		usable.filter((f) => f.width * f.height <= 1920 * 1080).at(-1) ?? usable[0]
	);
}

export function stockSearchUrl(input: StockRequest, key: string): URL {
	const { provider, kind, query, page, orientation } = input;
	if (provider === "openverse") {
		const url = new URL("https://api.openverse.org/v1/images/");
		url.searchParams.set("q", query || "background");
		url.searchParams.set("license", "cc0,pdm");
		// Skip scanned artwork, which otherwise floods many searches.
		url.searchParams.set("category", "photograph,illustration");
		url.searchParams.set("page", String(page));
		// Openverse allows at most 20 results per page without a registered key.
		url.searchParams.set("page_size", "20");
		if (orientation !== "all")
			url.searchParams.set(
				"aspect_ratio",
				orientation === "landscape" ? "wide" : "tall",
			);
		return url;
	}
	const url = new URL(
		provider === "pexels"
			? `https://api.pexels.com/v1/${kind === "video" ? "videos/" : ""}${query ? "search" : kind === "video" ? "popular" : "curated"}`
			: `https://pixabay.com/api/${kind === "video" ? "videos/" : ""}`,
	);
	url.searchParams.set("page", String(page));
	url.searchParams.set("per_page", "24");
	if (provider === "pexels") {
		if (query) url.searchParams.set("query", query);
		if (orientation !== "all") url.searchParams.set("orientation", orientation);
	} else {
		url.searchParams.set("key", key);
		url.searchParams.set("safesearch", "true");
		if (query) url.searchParams.set("q", query);
		if (input.backgrounds) url.searchParams.set("category", "backgrounds");
		if (kind === "photo") {
			url.searchParams.set("image_type", "photo");
			if (orientation !== "all")
				url.searchParams.set(
					"orientation",
					orientation === "landscape" ? "horizontal" : "vertical",
				);
		}
	}
	return url;
}

export function normalizeStockResults(
	input: StockRequest,
	raw: unknown,
): StockResult {
	const items: StockItem[] = [];
	let total: number;
	let rawCount: number;
	if (input.provider === "openverse") {
		const data = z
			.object({
				results: z.array(z.unknown()).max(24),
				result_count: z.number().int().nonnegative(),
				page_count: z.number().int().nonnegative(),
			})
			.parse(raw);
		rawCount = data.results.length;
		for (const value of data.results) {
			const parsed = openverseImage.safeParse(value);
			if (!parsed.success) continue;
			const p = parsed.data;
			const license =
				OPENVERSE_LICENSES[p.license as keyof typeof OPENVERSE_LICENSES];
			if (
				p.mature ||
				!license ||
				!p.width ||
				!p.height ||
				!isStockMediaUrl(p.url) ||
				!isStockMediaUrl(p.thumbnail)
			)
				continue;
			const item = stockItemSchema.safeParse({
				id: p.id,
				provider: "openverse",
				kind: "photo",
				title: p.title?.trim() || "Untitled image",
				creator: p.creator?.trim() || "Unknown creator",
				sourceUrl: p.foreign_landing_url,
				previewUrl: p.thumbnail,
				downloadUrl: p.url,
				width: p.width,
				height: p.height,
				license: license.name,
				licenseUrl: license.url,
			});
			if (item.success) items.push(item.data);
		}
		return stockResultSchema.parse({
			items,
			total: data.result_count,
			hasMore: rawCount > 0 && input.page < data.page_count,
		});
	}
	if (input.provider === "pexels" && input.kind === "photo") {
		const data = z
			.object({
				photos: z.array(photo).max(24),
				total_results: z.number().int().nonnegative().optional(),
				next_page: z.string().optional(),
			})
			.parse(raw);
		rawCount = data.photos.length;
		total =
			data.total_results ??
			(input.page - 1) * 24 + rawCount + (data.next_page ? 1 : 0);
		for (const p of data.photos)
			items.push({
				id: String(p.id),
				provider: "pexels",
				kind: "photo",
				title: p.alt || `Photo by ${p.photographer}`,
				creator: p.photographer,
				sourceUrl: p.url,
				previewUrl: p.src.medium,
				downloadUrl: p.src.original,
				width: p.width,
				height: p.height,
			});
	} else if (input.provider === "pexels") {
		const data = z
			.object({
				videos: z.array(video).max(24),
				total_results: z.number().int().nonnegative().optional(),
				next_page: z.string().optional(),
			})
			.parse(raw);
		rawCount = data.videos.length;
		total =
			data.total_results ??
			(input.page - 1) * 24 + rawCount + (data.next_page ? 1 : 0);
		for (const p of data.videos) {
			const file = bestVideo(
				p.video_files
					.filter((f) => f.file_type === "video/mp4")
					.map((f) => ({
						url: f.link,
						width: f.width ?? 0,
						height: f.height ?? 0,
					})),
			);
			if (file)
				items.push({
					id: String(p.id),
					provider: "pexels",
					kind: "video",
					title: `Video by ${p.user.name}`,
					creator: p.user.name,
					sourceUrl: p.url,
					previewUrl: p.image,
					downloadUrl: file.url,
					width: file.width,
					height: file.height,
					duration: p.duration,
				});
		}
	} else if (input.kind === "photo") {
		const data = z
			.object({
				hits: z.array(pixabayPhoto).max(24),
				totalHits: z.number().int().nonnegative(),
			})
			.parse(raw);
		total = data.totalHits;
		rawCount = data.hits.length;
		for (const p of data.hits)
			items.push({
				id: String(p.id),
				provider: "pixabay",
				kind: "photo",
				title: p.tags,
				creator: p.user,
				sourceUrl: p.pageURL,
				previewUrl: p.webformatURL,
				downloadUrl: p.largeImageURL,
				width: p.imageWidth,
				height: p.imageHeight,
			});
	} else {
		const data = z
			.object({
				hits: z.array(pixabayVideo).max(24),
				totalHits: z.number().int().nonnegative(),
			})
			.parse(raw);
		total = data.totalHits;
		rawCount = data.hits.length;
		for (const p of data.hits) {
			const file = bestVideo(Object.values(p.videos));
			if (file?.thumbnail)
				items.push({
					id: String(p.id),
					provider: "pixabay",
					kind: "video",
					title: p.tags,
					creator: p.user,
					sourceUrl: p.pageURL,
					previewUrl: file.thumbnail,
					downloadUrl: file.url,
					width: file.width,
					height: file.height,
					duration: p.duration,
				});
		}
	}
	return stockResultSchema.parse({
		items,
		total,
		hasMore: rawCount > 0 && input.page * 24 < total && input.page < 100,
	});
}

export async function searchStockProvider(
	input: StockRequest,
	key: string,
	signal?: AbortSignal,
): Promise<StockResult> {
	const response = await fetch(stockSearchUrl(input, key), {
		headers:
			input.provider === "pexels"
				? { Authorization: key }
				: input.provider === "openverse"
					? { "User-Agent": OPENVERSE_USER_AGENT }
					: {},
		signal: signal ?? AbortSignal.timeout(15000),
		cache: "no-store",
		redirect: "error",
	});
	if (!response.ok) {
		if (
			response.status === 403 &&
			response.headers.get("content-type")?.includes("text/html")
		)
			throw new Error(
				"Stock search unavailable (HTTP 403). The provider blocked this server request. Try again later.",
			);
		if ([400, 401, 403].includes(response.status))
			throw new Error(
				"The provider rejected this request. Check the configured API key and provider access.",
			);
		if (response.status === 429)
			throw new Error(
				"Search limit reached. Wait a while before trying again.",
			);
		throw new Error(
			`Stock search unavailable (HTTP ${response.status}). Try again.`,
		);
	}
	return normalizeStockResults(input, await response.json());
}
