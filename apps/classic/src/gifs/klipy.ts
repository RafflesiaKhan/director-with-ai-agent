import { z } from "zod";

export const GIF_PAGE_SIZE = 48;

export const gifRequestSchema = z.object({
	query: z.string().trim().max(100).default(""),
	page: z.coerce.number().int().min(1).max(50).default(1),
});
export type GifRequest = z.infer<typeof gifRequestSchema>;

export function isKlipyMediaUrl(value: string) {
	try {
		const url = new URL(value);
		return (
			url.protocol === "https:" &&
			url.hostname === "static.klipy.com" &&
			!url.username &&
			!url.password &&
			!url.port &&
			url.pathname.startsWith("/ii/")
		);
	} catch {
		return false;
	}
}

const mediaUrl = z.string().refine(isKlipyMediaUrl);
export const gifItemSchema = z.object({
	slug: z.string().regex(/^[a-z0-9-]{1,200}$/i),
	title: z.string(),
	previewUrl: mediaUrl,
	largePreviewUrl: mediaUrl,
	mp4Url: mediaUrl,
	width: z.number().int().positive(),
	height: z.number().int().positive(),
});
export type GifItem = z.infer<typeof gifItemSchema>;

export const gifResultSchema = z.object({
	items: z.array(gifItemSchema).max(GIF_PAGE_SIZE),
	hasMore: z.boolean(),
});
export type GifResult = z.infer<typeof gifResultSchema>;

const rendition = z.object({
	url: z.string(),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
});
const klipyItem = z.object({
	slug: z.string(),
	title: z.string().nullish(),
	type: z.string(),
	file: z.object({
		hd: z.object({ mp4: rendition, webp: rendition.optional() }),
		sm: z.object({ webp: rendition, gif: rendition.optional() }),
	}),
});

export function normalizeKlipyItem(value: unknown): GifItem | null {
	const parsed = klipyItem.safeParse(value);
	if (!parsed.success || parsed.data.type !== "gif") return null;
	const { slug, title, file } = parsed.data;
	const item = gifItemSchema.safeParse({
		slug,
		title: title?.trim() || "GIF",
		previewUrl: file.sm.webp.url,
		largePreviewUrl: file.hd.webp?.url ?? file.sm.webp.url,
		mp4Url: file.hd.mp4.url,
		width: file.hd.mp4.width,
		height: file.hd.mp4.height,
	});
	return item.success ? item.data : null;
}

export function klipySearchUrl(input: GifRequest, key: string): URL {
	const url = new URL(
		`https://api.klipy.com/api/v1/${encodeURIComponent(key)}/gifs/${input.query ? "search" : "trending"}`,
	);
	if (input.query) url.searchParams.set("q", input.query);
	url.searchParams.set("page", String(input.page));
	url.searchParams.set("per_page", String(GIF_PAGE_SIZE));
	// Anonymous, fixed ID: no viewer information is sent to KLIPY.
	url.searchParams.set("customer_id", "opencut-local");
	return url;
}

export async function searchKlipy(
	input: GifRequest,
	key: string,
	signal?: AbortSignal,
): Promise<GifResult> {
	const response = await fetch(klipySearchUrl(input, key), {
		signal: signal ?? AbortSignal.timeout(20000),
		redirect: "error",
		cache: "no-store",
	});
	if (!response.ok)
		throw new Error(
			response.status === 429
				? "GIF search limit reached. Wait a moment and try again."
				: response.status === 404 || response.status === 401
					? "KLIPY rejected the API key. Check KLIPY_API_KEY in .env.local."
					: `GIF search unavailable (HTTP ${response.status}). Try again later.`,
		);
	const data = z
		.object({
			result: z.literal(true),
			data: z.object({
				data: z.array(z.unknown()).max(GIF_PAGE_SIZE),
				has_next: z.boolean().optional(),
			}),
		})
		.parse(await response.json());
	return {
		items: data.data.data
			.map(normalizeKlipyItem)
			.filter((item): item is GifItem => item !== null),
		hasMore: Boolean(data.data.has_next),
	};
}
