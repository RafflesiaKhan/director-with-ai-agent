import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { narrationTips, usesAudioTags } from "@/elevenlabs/elevenlabs";
import { GET, POST } from "./route";
import { POST as ALIGN } from "./align/route";

const saved = process.env.ELEVENLABS_API_KEY;
const host = "localhost:3000";
const origin = `http://${host}`;
let fetchMock: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;

beforeEach(() => {
	process.env.ELEVENLABS_API_KEY = "test-key";
	fetchMock = spyOn(globalThis, "fetch");
});
afterEach(() => {
	fetchMock.mockRestore();
	if (saved === undefined) delete process.env.ELEVENLABS_API_KEY;
	else process.env.ELEVENLABS_API_KEY = saved;
});

const get = (headers: Record<string, string> = {}) =>
	GET(
		new Request(`${origin}/api/elevenlabs`, { headers: { host, ...headers } }),
	);
const post = (body: unknown, headers: Record<string, string> = {}) =>
	POST(
		new Request(`${origin}/api/elevenlabs`, {
			method: "POST",
			headers: { host, origin, "content-type": "application/json", ...headers },
			body: JSON.stringify(body),
		}),
	);
const speech = {
	text: "Hello there.",
	voiceId: "abc123",
	modelId: "eleven_v4",
	speed: 1,
};

test("lists speech models and voices without exposing the key", async () => {
	fetchMock.mockImplementation((async (url: string) =>
		Response.json(
			String(url).includes("/v1/models")
				? [
						{
							model_id: "eleven_v4",
							name: "Eleven v4",
							description: "Expressive",
							can_do_text_to_speech: true,
							maximum_text_length_per_request: 10000,
						},
						{ model_id: "scribe", can_do_text_to_speech: false },
					]
				: {
						voices: [
							{
								voice_id: "abc123",
								name: "Rachel",
								category: "premade",
								labels: { Gender: "female", "Use Case": "narration" },
								preview_url: "https://example.com/rachel.mp3",
							},
						],
					},
		)) as unknown as typeof fetch);
	const response = await get();
	const body = await response.json();
	expect(body).toEqual({
		models: [
			{
				id: "eleven_v4",
				name: "Eleven v4",
				description: "Expressive",
				maxChars: 10000,
			},
		],
		voices: [
			{
				id: "abc123",
				name: "Rachel",
				category: "premade",
				description: "",
				labels: { gender: "female", use_case: "narration" },
				previewUrl: "https://example.com/rachel.mp3",
			},
		],
	});
	expect(JSON.stringify(body)).not.toContain("test-key");
	for (const [, init] of fetchMock.mock.calls) {
		expect((init?.headers as Record<string, string>)["xi-api-key"]).toBe(
			"test-key",
		);
	}
});

test("sends the script to the chosen voice and model and returns MP3 audio", async () => {
	fetchMock.mockResolvedValue(new Response("mp3-bytes"));
	const response = await post(speech);
	expect(response.headers.get("content-type")).toBe("audio/mpeg");
	expect(await response.text()).toBe("mp3-bytes");
	const [url, init] = fetchMock.mock.calls[0];
	expect(String(url)).toBe(
		"https://api.elevenlabs.io/v1/text-to-speech/abc123?output_format=mp3_44100_128",
	);
	expect(JSON.parse(init?.body as string)).toEqual({
		text: "Hello there.",
		model_id: "eleven_v4",
		voice_settings: { speed: 1 },
	});
});

test("refuses invalid requests before calling ElevenLabs", async () => {
	for (const body of [
		{ ...speech, text: " " },
		{ ...speech, voiceId: "../v1/user" },
		{ ...speech, modelId: "Bad Model" },
		{ ...speech, speed: 3 },
		{ ...speech, extra: true },
	]) {
		expect((await post(body)).status).toBe(400);
	}
	expect((await post(speech, { origin: "http://evil.example" })).status).toBe(
		403,
	);
	expect((await get({ host: "example.com" })).status).toBe(401);
	delete process.env.ELEVENLABS_API_KEY;
	expect((await post(speech)).status).toBe(503);
	expect(fetchMock).not.toHaveBeenCalled();
});

test("reports ElevenLabs failures in plain words", async () => {
	fetchMock.mockResolvedValue(
		Response.json(
			{ detail: { status: "quota_exceeded", message: "Quota exceeded." } },
			{ status: 402 },
		),
	);
	const failed = await post(speech);
	expect(failed.status).toBe(502);
	expect((await failed.json()).error).toContain("Quota exceeded.");
	fetchMock.mockResolvedValue(Response.json({}, { status: 401 }));
	expect((await (await post(speech)).json()).error).toContain(
		"rejected the API key",
	);
});

test("gives pause advice that matches the model family", () => {
	expect(usesAudioTags("eleven_v4")).toBe(true);
	expect(usesAudioTags("eleven_v3")).toBe(true);
	expect(usesAudioTags("eleven_multilingual_v2")).toBe(false);
	expect(narrationTips("eleven_v4").join(" ")).toContain("[short pause]");
	expect(narrationTips("eleven_flash_v2_5").join(" ")).toContain("<break");
});

test("with timestamps, returns the audio and its spoken word timings", async () => {
	const characters = [..."[calm] Hi you"];
	fetchMock.mockImplementation((async (url: string, init: RequestInit) => {
		expect(String(url)).toContain(
			"/v1/text-to-speech/abc123/with-timestamps?output_format=mp3_44100_128",
		);
		expect(JSON.parse(String(init.body)).text).toBe("[calm] Hi you");
		return Response.json({
			audio_base64: "SUQz",
			alignment: {
				characters,
				character_start_times_seconds: characters.map((_, i) => i / 10),
				character_end_times_seconds: characters.map((_, i) => (i + 1) / 10),
			},
		});
	}) as unknown as typeof fetch);
	const response = await post({
		...speech,
		text: "[calm] Hi you",
		timestamps: true,
	});
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		audioBase64: "SUQz",
		words: [
			{ word: "Hi", start: 0.7, end: 0.9 },
			{ word: "you", start: 1, end: 1.3 },
		],
	});
});

const align = (form: FormData, headers: Record<string, string> = {}) =>
	ALIGN(
		new Request(`${origin}/api/elevenlabs/align`, {
			method: "POST",
			headers: { host, origin, ...headers },
			body: form,
		}),
	);

test("aligns existing audio with its script and returns the words", async () => {
	fetchMock.mockImplementation((async (url: string, init: RequestInit) => {
		expect(String(url)).toBe("https://api.elevenlabs.io/v1/forced-alignment");
		const body = init.body as FormData;
		expect(body.get("text")).toBe("Hi you");
		expect((body.get("file") as File).type).toBe("audio/mpeg");
		return Response.json({
			words: [
				{ text: "Hi", start: 0.1, end: 0.3, loss: 0 },
				{ text: " ", start: 0.3, end: 0.35, loss: 0 },
				{ text: "you", start: 0.35, end: 0.6, loss: 0 },
			],
			loss: 0,
		});
	}) as unknown as typeof fetch);
	const form = new FormData();
	form.set(
		"file",
		new File([new Uint8Array([1, 2])], "v.mp3", { type: "audio/mpeg" }),
	);
	form.set("text", "Hi you");
	const response = await align(form);
	expect(response.status).toBe(200);
	expect(await response.json()).toEqual({
		words: [
			{ word: "Hi", start: 0.1, end: 0.3 },
			{ word: "you", start: 0.35, end: 0.6 },
		],
	});
});

test("alignment refuses missing audio, and pages that are not local", async () => {
	const form = new FormData();
	form.set("text", "Hi you");
	expect((await align(form)).status).toBe(400);
	const remote = new FormData();
	remote.set(
		"file",
		new File([new Uint8Array([1])], "v.mp3", { type: "audio/mpeg" }),
	);
	remote.set("text", "Hi");
	expect((await align(remote, { origin: "https://evil.example" })).status).toBe(
		403,
	);
	expect(fetchMock).not.toHaveBeenCalled();
});

test("a rejected key shows ElevenLabs' own reason, such as a missing permission", async () => {
	fetchMock.mockImplementation((async () =>
		Response.json(
			{
				detail: {
					status: "missing_permissions",
					message:
						"The API key you used is missing the permission forced_alignment to execute this operation.",
				},
			},
			{ status: 401 },
		)) as unknown as typeof fetch);
	const form = new FormData();
	form.set(
		"file",
		new File([new Uint8Array([1])], "v.mp3", { type: "audio/mpeg" }),
	);
	form.set("text", "Hi");
	const response = await align(form);
	expect((await response.json()).error).toBe(
		"ElevenLabs rejected the API key: The API key you used is missing the permission forced_alignment to execute this operation.",
	);
});
