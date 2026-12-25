import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import {
	normalizeStockResults,
	stockSearchUrl,
	searchStockProvider,
} from "../providers";
import {
	isStockMediaUrl,
	stockRequestSchema,
	type StockItem,
	type StockRequest,
} from "../types";
import { searchStockMedia, downloadStockFile } from "../client";
import {
	POST,
	GET as getKeyStatus,
} from "../../app/api/stock-media/search/route";
import { GET } from "../../app/api/stock-media/file/route";

const input: StockRequest = {
	provider: "pexels",
	kind: "photo",
	query: "nature & sky",
	page: 1,
	orientation: "landscape",
};
const image =
	"https://images.pexels.com/photos/2014422/pexels-photo-2014422.jpeg";
const clip = "https://videos.pexels.com/video-files/1/1-hd.mp4";
const item: StockItem = {
	id: "1",
	provider: "pexels",
	kind: "photo",
	title: "Nature",
	creator: "Creator",
	previewUrl: image,
	downloadUrl: image,
	sourceUrl: "https://www.pexels.com/photo/1/",
	width: 1200,
	height: 800,
};
const pexelsPhoto = {
	id: 1,
	url: item.sourceUrl,
	photographer: "Creator",
	alt: "Nature",
	width: 1200,
	height: 800,
	src: { original: image, medium: image },
};
const originalStorage = Object.getOwnPropertyDescriptor(
	globalThis,
	"localStorage",
);
const originalKeys = {
	pexels: process.env.PEXELS_API_KEY,
	pixabay: process.env.PIXABAY_API_KEY,
};
let fetchSpy: ReturnType<typeof spyOn>;
const cache = new Map<string, string>();
beforeEach(() => {
	delete process.env.PEXELS_API_KEY;
	delete process.env.PIXABAY_API_KEY;
	fetchSpy = spyOn(globalThis, "fetch");
	cache.clear();
	Object.defineProperty(globalThis, "localStorage", {
		configurable: true,
		value: {
			getItem: (key: string) => cache.get(key) ?? null,
			setItem: (key: string, value: string) => cache.set(key, value),
			removeItem: (key: string) => cache.delete(key),
			key: (index: number) => [...cache.keys()][index] ?? null,
			get length() {
				return cache.size;
			},
		},
	});
});
afterEach(() => {
	if (originalKeys.pexels === undefined) delete process.env.PEXELS_API_KEY;
	else process.env.PEXELS_API_KEY = originalKeys.pexels;
	if (originalKeys.pixabay === undefined) delete process.env.PIXABAY_API_KEY;
	else process.env.PIXABAY_API_KEY = originalKeys.pixabay;
	fetchSpy.mockRestore();
	if (originalStorage)
		Object.defineProperty(globalThis, "localStorage", originalStorage);
	else Reflect.deleteProperty(globalThis, "localStorage");
});

function sameOriginRequest(url: string, init?: RequestInit) {
	const { host, origin } = new URL(url);
	const headers = new Headers(init?.headers);
	headers.set("host", host);
	headers.set("origin", origin);
	return new Request(url, { ...init, headers });
}

test("Pexels photos encode search without putting the API key in the URL", async () => {
	const url = stockSearchUrl(input, "private-key");
	expect(url.origin + url.pathname).toBe("https://api.pexels.com/v1/search");
	expect(url.searchParams.get("query")).toBe("nature & sky");
	expect(url.searchParams.get("orientation")).toBe("landscape");
	expect(url.href).not.toContain("private-key");
	fetchSpy.mockResolvedValue(
		Response.json({ photos: [pexelsPhoto], total_results: 30 }),
	);
	expect(
		(await searchStockProvider(input, "private-key")).items[0].creator,
	).toBe("Creator");
	expect(fetchSpy.mock.calls[0][1].headers).toEqual({
		Authorization: "private-key",
	});
});
test("Pexels videos use the current endpoint and choose an MP4 up to Full HD", () => {
	expect(stockSearchUrl({ ...input, kind: "video" }, "x").pathname).toBe(
		"/v1/videos/search",
	);
	const result = normalizeStockResults(
		{ ...input, kind: "video" },
		{
			videos: [
				{
					id: 2,
					url: "https://www.pexels.com/video/2/",
					image,
					duration: 8,
					user: { name: "Maker" },
					video_files: [
						{ link: clip, file_type: "video/mp4", width: 1280, height: 720 },
						{
							link: `${clip}?4k`,
							file_type: "video/mp4",
							width: 3840,
							height: 2160,
						},
					],
				},
			],
			total_results: 1,
		},
	);
	expect(result.items[0]).toMatchObject({
		kind: "video",
		width: 1280,
		height: 720,
		creator: "Maker",
		duration: 8,
	});
});
test("empty Pexels queries use curated photos and popular videos", () => {
	expect(stockSearchUrl({ ...input, query: "" }, "x").pathname).toBe(
		"/v1/curated",
	);
	expect(
		stockSearchUrl({ ...input, query: "", kind: "video" }, "x").pathname,
	).toBe("/v1/videos/popular");
});
test("Pixabay photos map orientation and retain creator/source information", () => {
	const request = { ...input, provider: "pixabay" as const };
	const url = stockSearchUrl(request, "pixabay-key");
	expect(url.searchParams.get("key")).toBe("pixabay-key");
	expect(url.searchParams.get("orientation")).toBe("horizontal");
	expect(url.searchParams.get("safesearch")).toBe("true");
	const result = normalizeStockResults(request, {
		totalHits: 50,
		hits: [
			{
				id: 3,
				pageURL: "https://pixabay.com/photos/3/",
				tags: "flowers",
				user: "Artist",
				webformatURL: "https://cdn.pixabay.com/photo/2020/1.jpg",
				largeImageURL: "https://pixabay.com/get/flower.jpg",
				imageWidth: 2000,
				imageHeight: 1000,
			},
		],
	});
	expect(result.items[0]).toMatchObject({
		provider: "pixabay",
		creator: "Artist",
		title: "flowers",
	});
	expect(result.hasMore).toBe(true);
});
test("Pixabay videos use rendition thumbnails and do not send unsupported orientation", () => {
	const request = {
		...input,
		provider: "pixabay" as const,
		kind: "video" as const,
	};
	const url = stockSearchUrl(request, "x");
	expect(url.pathname).toBe("/api/videos/");
	expect(url.searchParams.has("orientation")).toBe(false);
	const result = normalizeStockResults(request, {
		totalHits: 1,
		hits: [
			{
				id: 4,
				pageURL: "https://pixabay.com/videos/4/",
				tags: "city",
				user: "Maker",
				duration: 4,
				videos: {
					medium: {
						url: "https://cdn.pixabay.com/video/2020/4.mp4",
						thumbnail: "https://cdn.pixabay.com/video/2020/4.jpg",
						width: 1920,
						height: 1080,
					},
					large: { url: "", width: 0, height: 0 },
				},
			},
		],
	});
	expect(result.items[0].previewUrl).toEndWith("4.jpg");
	expect(result.items[0].width).toBe(1920);
});
test("invalid inputs and malicious media URLs are rejected", () => {
	expect(
		stockRequestSchema.safeParse({ ...input, query: "x".repeat(101) }).success,
	).toBe(false);
	expect(stockRequestSchema.safeParse({ ...input, page: 0 }).success).toBe(
		false,
	);
	for (const url of [
		"http://127.0.0.1/a",
		"https://images.pexels.com.evil.test/photos/1.jpg",
		"https://user:pass@images.pexels.com/photos/1.jpg",
		"https://images.pexels.com:8080/photos/1.jpg",
		"https://images.pexels.com/private",
	])
		expect(isStockMediaUrl(url)).toBe(false);
	expect(() =>
		normalizeStockResults(input, {
			photos: [
				{
					...pexelsPhoto,
					src: { original: "https://evil.test/x", medium: image },
				},
			],
			total_results: 1,
		}),
	).toThrow();
});
test("provider failures do not echo credentials", async () => {
	fetchSpy.mockResolvedValue(
		new Response("secret-key was rejected", { status: 401 }),
	);
	const response = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				"x-stock-api-key": "secret-key",
			},
			body: JSON.stringify(input),
		}),
	);
	expect(response.status).toBe(502);
	expect(await response.text()).not.toContain("secret-key");
});
test("search route requires a key and validates input before fetching", async () => {
	const response = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			body: JSON.stringify(input),
		}),
	);
	expect(response.status).toBe(401);
	expect(fetchSpy).not.toHaveBeenCalled();
	const invalid = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			body: JSON.stringify({ ...input, provider: "other" }),
		}),
	);
	expect(invalid.status).toBe(400);
});
test("24-hour cache avoids repeated requests and contains no API keys", async () => {
	fetchSpy.mockImplementation(async () =>
		Response.json({ items: [item], total: 1, hasMore: false }),
	);
	const signal = new AbortController().signal;
	await searchStockMedia(input, "secret-key", signal);
	await searchStockMedia(
		{ ...input, query: ` ${input.query} ` },
		"secret-key",
		signal,
	);
	expect(fetchSpy).toHaveBeenCalledTimes(1);
	expect(JSON.stringify([...cache])).not.toContain("secret-key");
	const key = [...cache.keys()][0];
	const saved = JSON.parse(cache.get(key) ?? "null");
	saved.time = Date.now() - 25 * 60 * 60 * 1000;
	cache.set(key, JSON.stringify(saved));
	await searchStockMedia(input, "secret-key", signal);
	expect(fetchSpy).toHaveBeenCalledTimes(2);
});
test("download route blocks unknown hosts and untrusted redirects", async () => {
	expect(
		(
			await GET(
				sameOriginRequest(
					"http://localhost/api/file?url=https://localhost/test",
				),
			)
		).status,
	).toBe(400);
	expect(fetchSpy).not.toHaveBeenCalled();
	fetchSpy.mockResolvedValue(
		new Response(null, {
			status: 302,
			headers: { Location: "http://127.0.0.1/private" },
		}),
	);
	expect(
		(
			await GET(
				sameOriginRequest(
					`http://localhost/api/file?${new URLSearchParams({ url: image })}`,
				),
			)
		).status,
	).toBe(502);
});
test("download route validates media type and declared size", async () => {
	fetchSpy.mockResolvedValue(
		new Response("html", { headers: { "Content-Type": "text/html" } }),
	);
	expect(
		(
			await GET(
				sameOriginRequest(
					`http://localhost/api/file?${new URLSearchParams({ url: image })}`,
				),
			)
		).status,
	).toBe(415);
	fetchSpy.mockResolvedValue(
		new Response("image", {
			headers: {
				"Content-Type": "image/jpeg",
				"Content-Length": String(151 * 1024 * 1024),
			},
		}),
	);
	expect(
		(
			await GET(
				sameOriginRequest(
					`http://localhost/api/file?${new URLSearchParams({ url: image })}`,
				),
			)
		).status,
	).toBe(413);
});
test("partial video response preserves range headers", async () => {
	fetchSpy.mockResolvedValue(
		new Response("clip", {
			status: 206,
			headers: { "Content-Type": "video/mp4", "Content-Range": "bytes 0-3/20" },
		}),
	);
	const response = await GET(
		sameOriginRequest(
			`http://localhost/api/file?${new URLSearchParams({ url: clip })}`,
			{ headers: { Range: "bytes=0-3" } },
		),
	);
	expect(response.status).toBe(206);
	expect(response.headers.get("content-range")).toBe("bytes 0-3/20");
	expect(await response.text()).toBe("clip");
	expect(fetchSpy.mock.calls[0][1].headers).toEqual({ Range: "bytes=0-3" });
});
test("import filenames and MIME types match the downloaded file", async () => {
	fetchSpy.mockResolvedValue(
		new Response(new Blob(["image"], { type: "image/jpeg" })),
	);
	const file = await downloadStockFile(item);
	expect(file.name).toBe("pexels-photo-1.jpg");
	expect(file.type).toBe("image/jpeg");
	fetchSpy.mockResolvedValue(
		new Response(new Blob(["html"], { type: "text/html" })),
	);
	await expect(downloadStockFile(item)).rejects.toThrow(
		"unexpected media format",
	);
});

test("streaming downloads enforce the size limit even without Content-Length", async () => {
	let sent = 0;
	const chunk = new Uint8Array(16 * 1024 * 1024);
	const stream = new ReadableStream<Uint8Array>({
		pull(controller) {
			if (sent++ < 10) controller.enqueue(chunk);
			else controller.close();
		},
	});
	fetchSpy.mockResolvedValue(
		new Response(stream, { headers: { "Content-Type": "video/mp4" } }),
	);
	const response = await GET(
		sameOriginRequest(
			`http://localhost/api/file?${new URLSearchParams({ url: clip })}`,
		),
	);
	await expect(
		(async () => {
			const reader = response.body?.getReader();
			if (!reader) throw new Error("No media body");
			while (!(await reader.read()).done) {
				/* Drain without retaining chunks. */
			}
		})(),
	).rejects.toThrow("Media is too large");
});

test("local key status exposes only booleans and is never cached", async () => {
	process.env.PIXABAY_API_KEY = "environment-secret";
	process.env.PEXELS_API_KEY = "  ";
	const response = await getKeyStatus(
		sameOriginRequest("http://localhost/api/stock-media/search"),
	);
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	const body = await response.text();
	expect(JSON.parse(body)).toEqual({ pexels: false, pixabay: true });
	expect(body).not.toContain("environment-secret");
	expect(fetchSpy).not.toHaveBeenCalled();
});
test("Pixabay uses its environment key without a browser key and never returns it", async () => {
	process.env.PIXABAY_API_KEY = "environment-secret";
	fetchSpy.mockResolvedValue(Response.json({ hits: [], totalHits: 0 }));
	const response = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			body: JSON.stringify({ ...input, provider: "pixabay" }),
		}),
	);
	expect(response.status).toBe(200);
	expect(
		new URL(String(fetchSpy.mock.calls[0][0])).searchParams.get("key"),
	).toBe("environment-secret");
	expect(await response.text()).not.toContain("environment-secret");
});
test("environment credentials take precedence and stay isolated to their provider", async () => {
	process.env.PEXELS_API_KEY = "local-pexels";
	fetchSpy.mockResolvedValue(Response.json({ photos: [], total_results: 0 }));
	const response = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			headers: { "x-stock-api-key": "session-override" },
			body: JSON.stringify(input),
		}),
	);
	expect(response.status).toBe(200);
	expect(fetchSpy.mock.calls[0][1]?.headers).toEqual({
		Authorization: "local-pexels",
	});
	const missing = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			body: JSON.stringify({ ...input, provider: "pixabay" }),
		}),
	);
	expect(missing.status).toBe(401);
});
test("invalid environment keys cannot reach a provider", async () => {
	process.env.PIXABAY_API_KEY = "bad\nkey";
	const response = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			body: JSON.stringify({ ...input, provider: "pixabay" }),
		}),
	);
	expect(response.status).toBe(401);
	expect(fetchSpy).not.toHaveBeenCalled();
});

test("HTML access challenges are reported separately from rejected API keys", async () => {
	process.env.PIXABAY_API_KEY = "environment-secret";
	fetchSpy.mockResolvedValue(
		new Response("<html>challenge environment-secret</html>", {
			status: 403,
			headers: { "Content-Type": "text/html; charset=UTF-8" },
		}),
	);
	const response = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			body: JSON.stringify({ ...input, provider: "pixabay" }),
		}),
	);
	expect(response.status).toBe(502);
	const body = await response.text();
	expect(body).toContain("The provider blocked this server request");
	expect(body).not.toContain("environment-secret");
	expect(body).not.toContain("<html>");
});
test("Backgrounds only adds Pixabay's backgrounds category for photos and videos", () => {
	const pixabay = { ...input, provider: "pixabay" as const, backgrounds: true };
	expect(stockSearchUrl(pixabay, "x").searchParams.get("category")).toBe(
		"backgrounds",
	);
	expect(
		stockSearchUrl({ ...pixabay, kind: "video" }, "x").searchParams.get(
			"category",
		),
	).toBe("backgrounds");
	expect(
		stockSearchUrl({ ...pixabay, backgrounds: false }, "x").searchParams.has(
			"category",
		),
	).toBe(false);
	expect(
		stockSearchUrl({ ...input, backgrounds: true }, "x").searchParams.has(
			"category",
		),
	).toBe(false);
	expect(stockRequestSchema.safeParse({ ...pixabay, page: 1 }).success).toBe(
		true,
	);
});
const openverseInput: StockRequest = {
	provider: "openverse",
	kind: "photo",
	query: "gradient",
	page: 1,
	orientation: "landscape",
	backgrounds: true,
};
const ovId = "0d3e1736-3c68-4873-9d5d-7acc098a7e3f";
const openverseImage = {
	id: ovId,
	title: "Blue gradient background",
	creator: "rawpixel",
	foreign_landing_url: "https://www.rawpixel.com/image/123",
	url: "https://images.rawpixel.com/image_1300/abc.jpg",
	thumbnail: `https://api.openverse.org/v1/images/${ovId}/thumb/`,
	width: 4752,
	height: 3168,
	license: "cc0",
	mature: false,
};
test("Openverse search needs no key and asks only for CC0/public-domain wide images", () => {
	const url = stockSearchUrl(openverseInput, "");
	expect(url.origin + url.pathname).toBe(
		"https://api.openverse.org/v1/images/",
	);
	expect(url.searchParams.get("q")).toBe("gradient");
	expect(url.searchParams.get("category")).toBe("photograph,illustration");
	expect(url.searchParams.get("license")).toBe("cc0,pdm");
	expect(url.searchParams.has("source")).toBe(false);
	expect(url.searchParams.get("aspect_ratio")).toBe("wide");
	expect(url.searchParams.get("page_size")).toBe("20");
	expect(
		stockSearchUrl(
			{ ...openverseInput, query: "", backgrounds: false },
			"",
		).searchParams.get("q"),
	).toBe("background");
});
test("Openverse results keep per-image licence and drop unsupported items", () => {
	const result = normalizeStockResults(openverseInput, {
		results: [
			openverseImage,
			{ ...openverseImage, id: crypto.randomUUID(), license: "by-nc" },
			{ ...openverseImage, id: crypto.randomUUID(), mature: true },
			{
				...openverseImage,
				id: crypto.randomUUID(),
				url: "https://evil.test/a.jpg",
			},
			{ ...openverseImage, id: crypto.randomUUID(), width: null },
			{ ...openverseImage, id: crypto.randomUUID(), license: "pdm" },
		],
		result_count: 240,
		page_count: 10,
	});
	expect(result.items.map((i) => i.license)).toEqual([
		"CC0 1.0",
		"Public Domain Mark 1.0",
	]);
	expect(result.items[0]).toMatchObject({
		provider: "openverse",
		kind: "photo",
		previewUrl: openverseImage.thumbnail,
		downloadUrl: openverseImage.url,
		sourceUrl: openverseImage.foreign_landing_url,
		licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
	});
	expect(result.hasMore).toBe(true);
});
test("search route serves Openverse without any key and sends a generic User-Agent", async () => {
	fetchSpy.mockResolvedValue(
		Response.json({
			results: [openverseImage],
			result_count: 1,
			page_count: 1,
		}),
	);
	const response = await POST(
		sameOriginRequest("http://localhost/api/stock-media/search", {
			method: "POST",
			body: JSON.stringify(openverseInput),
		}),
	);
	expect(response.status).toBe(200);
	expect((await response.json()).items).toHaveLength(1);
	expect(fetchSpy.mock.calls[0][1].headers).toEqual({
		"User-Agent": "DirectorWithAIAgent/0.1 (local video editor)",
	});
});
test("stock download allowlist accepts Openverse hosts but not lookalikes", () => {
	for (const ok of [
		openverseImage.url,
		openverseImage.thumbnail,
		"https://live.staticflickr.com/65535/1_2_b.jpg",
		"https://upload.wikimedia.org/wikipedia/commons/a/ab/X.jpg",
	])
		expect(isStockMediaUrl(ok)).toBe(true);
	for (const bad of [
		"https://images.rawpixel.com.evil.test/a.jpg",
		"https://api.openverse.org/v1/images/",
		"https://upload.wikimedia.org/other/a.jpg",
	])
		expect(isStockMediaUrl(bad)).toBe(false);
});
