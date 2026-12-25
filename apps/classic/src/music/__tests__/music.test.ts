import { afterEach, expect, spyOn, test } from "bun:test";
import { isMusicAudioUrl, musicRequestSchema, musicIdSchema } from "../types";
import {
	metadataText,
	supportedMusicLicense,
	normalizeOpenverse,
	normalizeWikimedia,
	searchMusic,
	resolveMusicItem,
} from "../providers";
import { GET as searchRoute } from "../../app/api/music/search/route";
import {
	GET as fileRoute,
	MAX_MUSIC_BYTES,
} from "../../app/api/music/file/route";
const id = "33d74b38-3baf-41b4-bfa8-27a292d26b0b";
const raw = {
	id,
	title: "Piano",
	creator: "Artist",
	foreign_landing_url: "https://www.jamendo.com/track/211720",
	url: "https://prod-1.storage.jamendo.com/?trackid=211720&format=mp32",
	license: "by",
	license_url: "https://creativecommons.org/licenses/by/4.0/",
	category: "music",
	duration: 70000,
	attribution: "Piano by Artist — CC BY 4.0",
};
const wiki = {
	pageid: 123,
	title: "File:Song.ogg",
	videoinfo: [
		{
			url: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Song.ogg",
			descriptionurl: "https://commons.wikimedia.org/wiki/File:Song.ogg",
			duration: 10,
			width: 0,
			height: 0,
			extmetadata: {
				Artist: {
					value:
						'<a href="//commons.wikimedia.org/wiki/User:Artist">Artist &amp; Friend</a>',
				},
				ObjectName: { value: "Song" },
				Credit: { value: "<b>Own work</b>" },
				LicenseUrl: { value: "http://creativecommons.org/licenses/by-sa/4.0" },
			},
			derivatives: [
				{
					src: "https://upload.wikimedia.org/wikipedia/commons/transcoded/a/ab/Song.ogg/Song.ogg.mp3",
					type: "audio/mpeg",
				},
			],
		},
	],
};
let fetchSpy: ReturnType<typeof spyOn> | undefined;
afterEach(() => {
	fetchSpy?.mockRestore();
	fetchSpy = undefined;
});
test("validates queries, pages and provider-specific IDs", () => {
	expect(
		musicRequestSchema.parse({ provider: "openverse", query: " piano " }),
	).toEqual({ provider: "openverse", query: "piano", page: 1 });
	for (const query of ["", "x".repeat(301)])
		expect(
			musicRequestSchema.safeParse({ provider: "openverse", query }).success,
		).toBe(false);
	expect(musicIdSchema.safeParse({ provider: "openverse", id }).success).toBe(
		true,
	);
	expect(
		musicIdSchema.safeParse({ provider: "wikimedia", id: "123" }).success,
	).toBe(true);
	for (const value of ["../foo", "https://evil.test", "0"])
		expect(
			musicIdSchema.safeParse({ provider: "wikimedia", id: value }).success,
		).toBe(false);
});
test("audio URL allowlist rejects local targets, credentials and lookalike hosts", () => {
	expect(isMusicAudioUrl(raw.url)).toBe(true);
	expect(isMusicAudioUrl(wiki.videoinfo[0].derivatives[0].src)).toBe(true);
	for (const url of [
		"https://localhost/song.mp3",
		"http://upload.wikimedia.org/wikipedia/commons/song.wav",
		"https://upload.wikimedia.org.evil.test/wikipedia/commons/song.wav",
		"https://user:password@upload.wikimedia.org/wikipedia/commons/song.wav",
		"https://upload.wikimedia.org:444/wikipedia/commons/song.wav",
		"https://prod-1.storage.jamendo.com/?trackid=oops",
	])
		expect(isMusicAudioUrl(url)).toBe(false);
});
test("licence filter excludes noncommercial, no-derivatives, unknown and malformed terms", () => {
	for (const url of [
		"https://creativecommons.org/licenses/by-nc/4.0/",
		"https://creativecommons.org/licenses/by-nd/4.0/",
		"https://evil.test/licenses/by/4.0/",
		"javascript:alert(1)",
	])
		expect(supportedMusicLicense(url)).toBeNull();
	expect(
		supportedMusicLicense("http://creativecommons.org/licenses/by-sa/4.0")
			?.name,
	).toBe("CC BY-SA 4.0");
	expect(
		supportedMusicLicense(
			"https://creativecommons.org/publicdomain/zero/1.0/deed.en",
		)?.name,
	).toBe("CC0 1.0");
});
test("Openverse mapping retains provenance, attribution, and millisecond duration", () => {
	const item = normalizeOpenverse(raw);
	expect(item).toMatchObject({
		id,
		creator: "Artist",
		license: "CC BY 4.0",
		duration: 70,
	});
	expect(item?.attribution).toContain(raw.foreign_landing_url);
	for (const patch of [
		{ category: "sound_effect" },
		{ mature: true },
		{ license: "by-nc" },
		{ url: "https://localhost/private" },
	])
		expect(normalizeOpenverse({ ...raw, ...patch })).toBeNull();
});
test("Wikimedia mapping uses MP3 derivative and decodes author/credit HTML as plain text", () => {
	expect(
		metadataText("<script>alert(1)</script><b>A&amp;B</b> <i>© 2026</i>"),
	).toBe("A&B © 2026");
	const item = normalizeWikimedia(wiki);
	expect(item).toMatchObject({
		creator: "Artist & Friend",
		audioUrl: wiki.videoinfo[0].derivatives[0].src,
		duration: 10,
		license: "CC BY-SA 4.0",
	});
	expect(item?.attribution).toContain("Own work");
	expect(item?.attribution).not.toContain("<a");
	expect(
		normalizeWikimedia({
			...wiki,
			videoinfo: [{ ...wiki.videoinfo[0], width: 100 }],
		}),
	).toBeNull();
});
test("Openverse search encodes input, filters licences, and paginates", async () => {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		Response.json({ results: [raw], page_count: 3 }),
	);
	const result = await searchMusic({
		provider: "openverse",
		query: "piano & calm",
		page: 2,
	});
	const url = new URL(String(fetchSpy.mock.calls[0][0]));
	expect(url.searchParams.get("q")).toBe("piano & calm");
	expect(url.searchParams.get("license_type")).toBe("commercial,modification");
	expect(url.searchParams.get("page")).toBe("2");
	expect(result.items).toHaveLength(1);
	expect(result.hasMore).toBe(true);
});
test("Wikimedia uses identified API requests, offset pagination and per-file metadata", async () => {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		Response.json({ query: { pages: [wiki] }, continue: { gsroffset: 24 } }),
	);
	const result = await searchMusic({
		provider: "wikimedia",
		query: "piano",
		page: 2,
	});
	const url = new URL(String(fetchSpy.mock.calls[0][0]));
	expect(url.searchParams.get("gsroffset")).toBe("12");
	expect(url.searchParams.get("prop")).toBe("videoinfo");
	expect(JSON.stringify(fetchSpy.mock.calls[0][1]?.headers)).toContain(
		"DirectorWithAIAgent",
	);
	expect(result.items[0].creator).toBe("Artist & Friend");
	expect(result.hasMore).toBe(true);
});
test("music routes reject invalid input before any fetch", async () => {
	fetchSpy = spyOn(globalThis, "fetch");
	expect(
		(
			await searchRoute(
				musicRequest(
					"http://local/api/music/search?provider=other&query=piano",
				),
			)
		).status,
	).toBe(400);
	expect(
		(
			await fileRoute(
				musicRequest(
					"http://local/api/music/file?provider=openverse&id=../../foo",
				),
			)
		).status,
	).toBe(400);
	expect(fetchSpy).not.toHaveBeenCalled();
});
test("rate limits and upstream bodies produce controlled search errors", async () => {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		new Response("private upstream text", { status: 429 }),
	);
	const response = await searchRoute(
		musicRequest(
			"http://local/api/music/search?provider=openverse&query=piano",
		),
	);
	expect(response.status).toBe(502);
	const text = await response.text();
	expect(text).toContain("limit reached");
	expect(text).not.toContain("private upstream");
});
test("detail resolution uses official provider IDs rather than browser download URLs", async () => {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(Response.json(raw));
	expect((await resolveMusicItem("openverse", id))?.audioUrl).toBe(raw.url);
	expect(String(fetchSpy.mock.calls[0][0])).toBe(
		`https://api.openverse.org/v1/audio/${id}/`,
	);
});
test("download blocks redirects to untrusted hosts", async () => {
	fetchSpy = spyOn(globalThis, "fetch")
		.mockResolvedValueOnce(Response.json(raw))
		.mockResolvedValueOnce(
			new Response("", {
				status: 302,
				headers: { location: "https://localhost/private" },
			}),
		);
	expect(
		(
			await fileRoute(
				musicRequest(`http://local/api/music/file?provider=openverse&id=${id}`),
			)
		).status,
	).toBe(400);
	expect(fetchSpy).toHaveBeenCalledTimes(2);
});
test("download follows trusted redirects with the music user agent and keeps the returned type", async () => {
	fetchSpy = spyOn(globalThis, "fetch")
		.mockResolvedValueOnce(Response.json(raw))
		.mockResolvedValueOnce(
			new Response("", {
				status: 302,
				headers: { location: raw.url },
			}),
		)
		.mockResolvedValueOnce(
			new Response("flac", { headers: { "content-type": "audio/flac" } }),
		);
	const response = await fileRoute(
		musicRequest(`http://local/api/music/file?provider=openverse&id=${id}`),
	);
	expect(response.status).toBe(200);
	expect(response.headers.get("content-type")).toBe("audio/flac");
	expect(fetchSpy.mock.calls[1][1]?.headers).toMatchObject({
		"User-Agent": expect.stringContaining("DirectorWithAIAgent"),
	});
	expect(fetchSpy).toHaveBeenCalledTimes(3);
});
test("download rejects unknown licences, nonaudio types and oversized declared files", async () => {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValueOnce(
		Response.json({ ...raw, license: "by-nc" }),
	);
	const request = () =>
		musicRequest(`http://local/api/music/file?provider=openverse&id=${id}`);
	expect((await fileRoute(request())).status).toBe(422);
	fetchSpy
		.mockResolvedValueOnce(Response.json(raw))
		.mockResolvedValueOnce(
			new Response("html", { headers: { "content-type": "text/html" } }),
		);
	expect((await fileRoute(request())).status).toBe(415);
	fetchSpy.mockResolvedValueOnce(Response.json(raw)).mockResolvedValueOnce(
		new Response("audio", {
			headers: {
				"content-type": "audio/mpeg",
				"content-length": String(MAX_MUSIC_BYTES + 1),
			},
		}),
	);
	expect((await fileRoute(request())).status).toBe(413);
});
test("download preserves range responses and enforces the streamed byte limit", async () => {
	fetchSpy = spyOn(globalThis, "fetch")
		.mockResolvedValueOnce(Response.json(raw))
		.mockResolvedValueOnce(
			new Response("mp3", {
				status: 206,
				headers: {
					"content-type": "audio/mpeg",
					"content-range": "bytes 0-2/20",
				},
			}),
		);
	const response = await fileRoute(
		musicRequest(`http://local/api/music/file?provider=openverse&id=${id}`, {
			headers: { Range: "bytes=0-2" },
		}),
	);
	expect(response.status).toBe(206);
	expect(response.headers.get("content-range")).toBe("bytes 0-2/20");
	expect(await response.text()).toBe("mp3");
	fetchSpy.mockResolvedValueOnce(Response.json(raw)).mockResolvedValueOnce(
		new Response(
			new ReadableStream({
				start(controller) {
					controller.enqueue(new Uint8Array(MAX_MUSIC_BYTES + 1));
					controller.close();
				},
			}),
			{ headers: { "content-type": "audio/mpeg" } },
		),
	);
	const limited = await fileRoute(
		musicRequest(`http://local/api/music/file?provider=openverse&id=${id}`),
	);
	await expect(limited.arrayBuffer()).rejects.toThrow();
});

function musicRequest(url: string, init?: RequestInit) {
	const headers = new Headers(init?.headers);
	headers.set("host", new URL(url).host);
	return new Request(url, { ...init, headers });
}

test("keyless hosted Music rejects cross-site search requests", async () => {
	fetchSpy = spyOn(globalThis, "fetch");
	const response = await searchRoute(
		musicRequest(
			"https://preview.example/api/music/search?provider=openverse&query=piano",
			{ headers: { "sec-fetch-site": "cross-site" } },
		),
	);
	expect(response.status).toBe(403);
	expect(fetchSpy).not.toHaveBeenCalled();
});
