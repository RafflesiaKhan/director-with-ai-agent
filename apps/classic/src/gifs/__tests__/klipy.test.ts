import { afterEach, expect, spyOn, test } from "bun:test";
import { GET } from "../../app/api/gifs/search/route";
import {
	createGifVideoFile,
	gifsProvider,
	MAX_GIF_BYTES,
	resetLoadedGifs,
} from "../../stickers/providers/gifs";
import {
	GIF_PAGE_SIZE,
	isKlipyMediaUrl,
	klipySearchUrl,
	normalizeKlipyItem,
} from "../klipy";

const media = (name: string) =>
	`https://static.klipy.com/ii/35ccce3d852f7995dd2da910f2abd795/b9/4d/${name}`;
const rendition = (name: string) => ({
	url: media(name),
	width: 498,
	height: 480,
	size: 1000,
});
const klipyGif = {
	id: 5544765380983011,
	slug: "bubu-dancing-dance--kW5f5SPEE",
	title: "Bubu the Cat Happy Dancing",
	type: "gif",
	file: {
		hd: { mp4: rendition("hd.mp4"), webp: rendition("hd.webp") },
		sm: { webp: rendition("sm.webp"), gif: rendition("sm.gif") },
	},
};
const upstream = (items: unknown[], hasNext = true) =>
	Response.json({
		result: true,
		data: { data: items, current_page: 1, per_page: 48, has_next: hasNext },
	});
const originalKey = process.env.KLIPY_API_KEY;

afterEach(() => {
	resetLoadedGifs();
	if (originalKey === undefined) delete process.env.KLIPY_API_KEY;
	else process.env.KLIPY_API_KEY = originalKey;
});

test("media allowlist accepts only KLIPY's static host over https", () => {
	expect(isKlipyMediaUrl(media("a.mp4"))).toBe(true);
	for (const url of [
		"http://static.klipy.com/ii/a.mp4",
		"https://static.klipy.com.evil.test/ii/a.mp4",
		"https://user:pw@static.klipy.com/ii/a.mp4",
		"https://static.klipy.com:444/ii/a.mp4",
		"https://static.klipy.com/other/a.mp4",
		"nope",
	])
		expect(isKlipyMediaUrl(url)).toBe(false);
});

test("normalization keeps GIFs with valid renditions and drops ads or bad hosts", () => {
	expect(normalizeKlipyItem(klipyGif)).toEqual({
		slug: klipyGif.slug,
		title: klipyGif.title,
		previewUrl: media("sm.webp"),
		largePreviewUrl: media("hd.webp"),
		mp4Url: media("hd.mp4"),
		width: 498,
		height: 480,
	});
	expect(normalizeKlipyItem({ ...klipyGif, type: "ad" })).toBeNull();
	expect(
		normalizeKlipyItem({
			...klipyGif,
			file: {
				...klipyGif.file,
				hd: { mp4: { ...rendition("x"), url: "https://evil.test/x.mp4" } },
			},
		}),
	).toBeNull();
	expect(normalizeKlipyItem({ slug: "x" })).toBeNull();
});

test("search URL uses trending for empty queries and sends an anonymous customer ID", () => {
	const trending = klipySearchUrl({ query: "", page: 1 }, "secret");
	expect(trending.pathname).toBe("/api/v1/secret/gifs/trending");
	expect(trending.searchParams.has("q")).toBe(false);
	const search = klipySearchUrl({ query: "thank you", page: 2 }, "secret");
	expect(search.pathname).toBe("/api/v1/secret/gifs/search");
	expect(search.searchParams.get("q")).toBe("thank you");
	expect(search.searchParams.get("page")).toBe("2");
	expect(search.searchParams.get("per_page")).toBe(String(GIF_PAGE_SIZE));
	expect(search.searchParams.get("customer_id")).toBe("opencut-local");
});

test("route needs a server key, validates input and never returns the key", async () => {
	delete process.env.KLIPY_API_KEY;
	const fetchSpy = spyOn(globalThis, "fetch");
	expect(
		(
			await GET(
				new Request("http://localhost/api/gifs/search?query=hi", {
					headers: { host: "localhost" },
				}),
			)
		).status,
	).toBe(503);
	process.env.KLIPY_API_KEY = "server-secret";
	expect(
		(
			await GET(
				new Request(
					`http://localhost/api/gifs/search?query=${"x".repeat(101)}`,
					{ headers: { host: "localhost" } },
				),
			)
		).status,
	).toBe(400);
	expect(fetchSpy).not.toHaveBeenCalled();
	fetchSpy.mockResolvedValue(upstream([klipyGif, { ...klipyGif, type: "ad" }]));
	const response = await GET(
		new Request("http://localhost/api/gifs/search?query=happy", {
			headers: { host: "localhost" },
		}),
	);
	const text = await response.text();
	expect(response.status).toBe(200);
	expect(text).not.toContain("server-secret");
	expect(JSON.parse(text).items).toHaveLength(1);
	fetchSpy.mockRestore();
});

test("route reports a rejected key and rate limits without leaking upstream bodies", async () => {
	process.env.KLIPY_API_KEY = "server-secret";
	const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValueOnce(
		new Response("<html>not found server-secret</html>", { status: 404 }),
	);
	let body = await (
		await GET(
			new Request("http://localhost/api/gifs/search", {
				headers: { host: "localhost" },
			}),
		)
	).json();
	expect(body.error).toContain("rejected the API key");
	fetchSpy.mockResolvedValueOnce(new Response("slow down", { status: 429 }));
	body = await (
		await GET(
			new Request("http://localhost/api/gifs/search", {
				headers: { host: "localhost" },
			}),
		)
	).json();
	expect(body.error).toContain("limit reached");
	fetchSpy.mockRestore();
});

test("provider loads trending, then downloads the MP4 rendition as a video file", async () => {
	const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
		input: RequestInfo | URL,
	) =>
		String(input).startsWith("/api/gifs/search")
			? Response.json({
					items: [normalizeKlipyItem(klipyGif)],
					hasMore: true,
				})
			: new Response(new Uint8Array(64), {
					headers: { "content-type": "video/mp4", "content-length": "64" },
				})) as typeof fetch);
	const { sections } = await gifsProvider.browse({});
	expect(sections[0].items.map((item) => item.id)).toEqual([
		`gifs:${klipyGif.slug}`,
	]);
	const file = await createGifVideoFile(`gifs:${klipyGif.slug}`);
	expect(file.type).toBe("video/mp4");
	expect(file.name).toBe("Bubu-the-Cat-Happy-Dancing.mp4");
	expect(String(fetchSpy.mock.calls[1][0])).toBe(media("hd.mp4"));
	fetchSpy.mockRestore();
});

test("download rejects unloaded GIFs, wrong types and oversized files", async () => {
	await expect(createGifVideoFile("gifs:unknown")).rejects.toThrow(
		"no longer loaded",
	);
	let download = new Response("<html>", {
		headers: { "content-type": "text/html" },
	});
	const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
		input: RequestInfo | URL,
	) =>
		String(input).startsWith("/api/gifs/search")
			? Response.json({ items: [normalizeKlipyItem(klipyGif)], hasMore: false })
			: download) as typeof fetch);
	await gifsProvider.search({ query: "bubu" });
	await expect(createGifVideoFile(`gifs:${klipyGif.slug}`)).rejects.toThrow(
		"unsupported file type",
	);
	download = new Response(new Uint8Array(8), {
		headers: {
			"content-type": "video/mp4",
			"content-length": String(MAX_GIF_BYTES + 1),
		},
	});
	await expect(createGifVideoFile(`gifs:${klipyGif.slug}`)).rejects.toThrow(
		"larger than 25 MB",
	);
	fetchSpy.mockRestore();
});
