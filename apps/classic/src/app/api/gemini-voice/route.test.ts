import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import { GET, POST } from "./route";
const original = process.env.GEMINI_API_KEY;
let mocked: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;
const host = "localhost:3101";
const fixture = () => {
	const b = new Uint8Array(48);
	b.set(new TextEncoder().encode("RIFF"));
	b.set(new TextEncoder().encode("WAVE"), 8);
	return Buffer.from(b).toString("base64");
};
const data = {
	model: "gemini-3.8-flash-tts",
	voice: "Kore",
	text: "Popy finds a shiny apple.",
	style: "Warm storytelling; a relaxed pace.",
};
const request = (body: object, headers: Record<string, string> = {}) =>
	new Request(`http://${host}/api/gemini-voice`, {
		method: "POST",
		headers: {
			host,
			origin: `http://${host}`,
			"content-type": "application/json",
			...headers,
		},
		body: JSON.stringify(body),
	});
beforeEach(() => {
	process.env.GEMINI_API_KEY = "test-key-never-returned";
	mocked = spyOn(globalThis, "fetch").mockResolvedValue(
		Response.json({ output_audio: { data: fixture() } }),
	);
});
afterEach(() => {
	mocked.mockRestore();
	if (original === undefined) delete process.env.GEMINI_API_KEY;
	else process.env.GEMINI_API_KEY = original;
});
test("configuration reports presence only and cross-origin requests cannot use the server credential", async () => {
	const result = await GET(
		new Request(`http://${host}/api/gemini-voice`, { headers: { host } }),
	);
	expect(await result.json()).toEqual({ configured: true });
	expect(
		(await POST(request(data, { origin: "https://evil.example" }))).status,
	).toBe(403);
	expect(
		(await POST(request(data, { "sec-fetch-site": "cross-site" }))).status,
	).toBe(403);
	expect(mocked).not.toHaveBeenCalled();
});
test("server speech keeps delivery style separate from verbatim text and returns validated WAV", async () => {
	const response = await POST(request(data));
	expect(response.headers.get("content-type")).toBe("audio/wav");
	expect((await response.arrayBuffer()).byteLength).toBe(48);
	const [url, init] = mocked.mock.calls[0];
	expect(url).toBe(
		"https://generativelanguage.googleapis.com/v1beta/interactions",
	);
	expect(init?.redirect).toBe("error");
	expect(JSON.parse(String(init?.body))).toMatchObject({
		input: [
			{
				type: "user_input",
				content: [
					{
						type: "text",
						text: data.text,
						annotations: [{ type: "speech_metadata", style: data.style }],
					},
				],
			},
		],
		generation_config: { speech_config: [{ voice: "Kore" }] },
	});
});
test("missing key and invalid model, voice or length cannot generate", async () => {
	for (const invalid of [
		{ ...data, model: "other" },
		{ ...data, voice: "unknown" },
		{ ...data, text: "x".repeat(5001) },
	])
		expect((await POST(request(invalid))).status).toBe(400);
	delete process.env.GEMINI_API_KEY;
	expect((await POST(request(data))).status).toBe(503);
	expect(mocked).not.toHaveBeenCalled();
});
test("legacy response audio remains supported and unsupported output cannot masquerade as WAV", async () => {
	mocked.mockResolvedValueOnce(
		Response.json({
			steps: [
				{ type: "model_output", content: [{ type: "audio", data: fixture() }] },
			],
		}),
	);
	expect((await POST(request(data))).status).toBe(200);
	mocked.mockResolvedValueOnce(
		Response.json({
			output_audio: { data: Buffer.from("not a wav").toString("base64") },
		}),
	);
	expect((await POST(request(data))).status).toBe(502);
});
test("provider errors do not expose credentials or trigger retry", async () => {
	mocked.mockResolvedValueOnce(
		Response.json(
			{ error: { message: process.env.GEMINI_API_KEY } },
			{ status: 429 },
		),
	);
	const response = await POST(request(data));
	expect(response.status).toBe(502);
	expect(await response.text()).not.toContain("test-key-never-returned");
	expect(mocked).toHaveBeenCalledTimes(1);
});
