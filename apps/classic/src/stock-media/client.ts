import { providerFetch } from "@/settings/browser-keys";
import {
	stockProviderNeedsKey,
	stockResultSchema,
	stockRequestSchema,
	type StockItem,
	type StockRequest,
	type StockResult,
} from "./types";
const CACHE_PREFIX = "opencut-stock-search:";
const CACHE_TTL = 24 * 60 * 60 * 1000;

export async function searchStockMedia(
	input: StockRequest,
	key: string,
	signal: AbortSignal,
): Promise<StockResult> {
	const request = stockRequestSchema.parse(input);
	const cacheKey = CACHE_PREFIX + JSON.stringify(request);
	try {
		const cached = JSON.parse(localStorage.getItem(cacheKey) ?? "null");
		if (
			cached &&
			Date.now() - cached.time < CACHE_TTL &&
			cached.time <= Date.now()
		) {
			const parsed = stockResultSchema.safeParse(cached.result);
			if (parsed.success) return parsed.data;
		}
	} catch {
		/* Search still works when browser cache is unavailable. */
	}
	const response = await providerFetch(
		"/api/stock-media/search",
		stockProviderNeedsKey(request.provider) ? request.provider : [],
		{
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				...(key ? { "x-stock-api-key": key } : {}),
			},
			body: JSON.stringify(request),
			signal,
		},
	);
	const data = await response.json();
	if (!response.ok)
		throw new Error(
			typeof data?.error === "string" ? data.error : "Stock search failed.",
		);
	const result = stockResultSchema.parse(data);
	try {
		for (let i = localStorage.length - 1; i >= 0; i--) {
			const k = localStorage.key(i);
			if (k?.startsWith(CACHE_PREFIX)) {
				try {
					if (
						Date.now() - JSON.parse(localStorage.getItem(k) ?? "null").time >=
						CACHE_TTL
					)
						localStorage.removeItem(k);
				} catch {
					localStorage.removeItem(k);
				}
			}
		}
		localStorage.setItem(
			cacheKey,
			JSON.stringify({ time: Date.now(), result }),
		);
	} catch {
		/* Cache quota must not discard successful search results. */
	}
	return result;
}
export function stockFileUrl(url: string) {
	return `/api/stock-media/file?${new URLSearchParams({ url })}`;
}
export async function downloadStockFile(item: StockItem): Promise<File> {
	const response = await fetch(stockFileUrl(item.downloadUrl), {
		signal: AbortSignal.timeout(60000),
	});
	if (!response.ok)
		throw new Error(
			response.status === 413
				? "This file exceeds the 150 MB import limit."
				: "Could not download this media. Try another result or retry.",
		);
	const blob = await response.blob();
	const extensions: Record<string, string> = {
		"image/jpeg": "jpg",
		"image/png": "png",
		"image/webp": "webp",
		"video/mp4": "mp4",
	};
	const ext = extensions[blob.type];
	if (
		!ext ||
		(item.kind === "photo"
			? !blob.type.startsWith("image/")
			: blob.type !== "video/mp4")
	)
		throw new Error("The provider returned an unexpected media format.");
	return new File([blob], `${item.provider}-${item.kind}-${item.id}.${ext}`, {
		type: blob.type,
	});
}
