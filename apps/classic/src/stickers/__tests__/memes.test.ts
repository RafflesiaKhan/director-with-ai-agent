import { afterEach, expect, spyOn, test } from "bun:test";
import {
	createMemeFile,
	IMGFLIP_TEMPLATES_URL,
	isImgflipImageUrl,
	MAX_MEME_BYTES,
	memesProvider,
	normalizeTemplates,
	resetMemeTemplates,
} from "../providers/memes";

const drake = {
	id: "181913649",
	name: "Drake Hotline Bling",
	url: "https://i.imgflip.com/30b1gx.jpg",
	width: 1200,
	height: 1200,
	box_count: 2,
	captions: 1587500,
};
const buttons = {
	id: "87743020",
	name: "Two Buttons",
	url: "https://i.imgflip.com/1g8my4.png",
	width: 600,
	height: 908,
	box_count: 3,
};
const payload = { success: true, data: { memes: [drake, buttons] } };

afterEach(() => resetMemeTemplates());

function mockTemplates(body: unknown = payload) {
	return spyOn(globalThis, "fetch").mockImplementation((async (
		input: RequestInfo | URL,
	) => {
		if (String(input) === IMGFLIP_TEMPLATES_URL) return Response.json(body);
		return new Response(new Uint8Array(64), {
			headers: { "content-type": "image/jpeg", "content-length": "64" },
		});
	}) as typeof fetch);
}

test("image URL allowlist accepts only Imgflip https jpg/png files", () => {
	expect(isImgflipImageUrl(drake.url)).toBe(true);
	expect(isImgflipImageUrl(buttons.url)).toBe(true);
	for (const url of [
		"http://i.imgflip.com/30b1gx.jpg",
		"https://i.imgflip.com.evil.test/30b1gx.jpg",
		"https://user:pw@i.imgflip.com/30b1gx.jpg",
		"https://i.imgflip.com:8443/30b1gx.jpg",
		"https://i.imgflip.com/30b1gx.gif",
		"https://i.imgflip.com/a/b.jpg",
		"not a url",
	])
		expect(isImgflipImageUrl(url)).toBe(false);
});

test("template normalization drops malformed and off-host entries", () => {
	const result = normalizeTemplates({
		success: true,
		data: {
			memes: [
				drake,
				{ ...buttons, url: "https://example.com/x.png" },
				{ ...drake, id: "not-a-number" },
				{ name: "missing fields" },
			],
		},
	});
	expect(result.map((item) => item.id)).toEqual([drake.id]);
	expect(() => normalizeTemplates({ success: false })).toThrow(
		"Meme templates are unavailable.",
	);
});

test("browse and search load the template list once and match names", async () => {
	const fetchSpy = mockTemplates();
	const { sections } = await memesProvider.browse({});
	expect(sections[0].title).toBe("Popular templates · 2");
	expect(sections[0].items.map((item) => item.id)).toEqual([
		"memes:181913649",
		"memes:87743020",
	]);
	const result = await memesProvider.search({ query: "two BUTTONS" });
	expect(result.items.map((item) => item.name)).toEqual(["Two Buttons"]);
	expect(memesProvider.resolveUrl({ stickerId: "memes:87743020" })).toBe(
		buttons.url,
	);
	expect(fetchSpy).toHaveBeenCalledTimes(1);
	fetchSpy.mockRestore();
});

test("a failed template request can be retried", async () => {
	const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValueOnce(
		new Response("busy", { status: 503 }),
	);
	await expect(memesProvider.browse({})).rejects.toThrow("HTTP 503");
	fetchSpy.mockRestore();
	const retry = mockTemplates();
	const { sections } = await memesProvider.browse({});
	expect(sections[0].items).toHaveLength(2);
	retry.mockRestore();
});

test("createMemeFile downloads the listed image with a typed file name", async () => {
	const fetchSpy = mockTemplates();
	const file = await createMemeFile("memes:181913649");
	expect(file.name).toBe("Drake-Hotline-Bling.jpg");
	expect(file.type).toBe("image/jpeg");
	expect(String(fetchSpy.mock.calls[1][0])).toBe(drake.url);
	await expect(createMemeFile("memes:999")).rejects.toThrow("no longer listed");
	fetchSpy.mockRestore();
});

test("createMemeFile rejects non-image and oversized responses", async () => {
	let response = new Response("<html>", {
		headers: { "content-type": "text/html" },
	});
	const fetchSpy = spyOn(globalThis, "fetch").mockImplementation((async (
		input: RequestInfo | URL,
	) =>
		String(input) === IMGFLIP_TEMPLATES_URL
			? Response.json(payload)
			: response) as typeof fetch);
	await expect(createMemeFile("memes:181913649")).rejects.toThrow(
		"unsupported image type",
	);
	response = new Response(new Uint8Array(8), {
		headers: {
			"content-type": "image/png",
			"content-length": String(MAX_MEME_BYTES + 1),
		},
	});
	await expect(createMemeFile("memes:87743020")).rejects.toThrow(
		"larger than 10 MB",
	);
	fetchSpy.mockRestore();
});
