import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, POST } from "./route";

let root = "";
const previous = process.env.HYPERFRAMES_WORKSPACE_DIR;

const get = (query: string, headers: Record<string, string> = {}) =>
	GET(
		new Request(`http://localhost:3000/api/hyperframes${query}`, {
			headers: { host: "localhost:3000", ...headers },
		}),
	);

beforeAll(async () => {
	root = await mkdtemp(join(tmpdir(), "hyperframes-route-"));
	process.env.HYPERFRAMES_WORKSPACE_DIR = root;
	const project = join(root, "demo");
	await mkdir(join(project, "assets", "audio"), { recursive: true });
	await mkdir(join(project, "renders"));
	await writeFile(
		join(project, "index.html"),
		'<div data-composition-id="main" data-duration="5" data-width="1920" data-height="1080"><audio id="v1" src="assets/audio/v1.wav" data-start="1" data-duration="2" data-track-index="3"></div>',
	);
	await writeFile(join(project, "assets", "audio", "v1.wav"), "wav");
	await writeFile(join(project, "renders", "demo.mp4"), "mp4");
	await writeFile(join(root, "secret.wav"), "secret");
	await symlink(
		join(root, "secret.wav"),
		join(project, "assets", "audio", "link.wav"),
	);
	await mkdir(join(root, "not-a-project"));
});

afterAll(async () => {
	if (previous === undefined) delete process.env.HYPERFRAMES_WORKSPACE_DIR;
	else process.env.HYPERFRAMES_WORKSPACE_DIR = previous;
	await rm(root, { recursive: true, force: true });
});

test("lists only folders that are HyperFrames projects", async () => {
	const response = await get("");
	expect(await response.json()).toEqual({
		projects: [{ name: "demo", render: "renders/demo.mp4" }],
	});
});

test("returns a project's layout and latest render", async () => {
	const body = await (await get("?project=demo")).json();
	expect(body.render).toBe("renders/demo.mp4");
	expect(body.layout.audio).toEqual([
		{
			id: "v1",
			src: "assets/audio/v1.wav",
			start: 1,
			duration: 2,
			volume: 1,
			track: 3,
		},
	]);
});
test("ignores malformed or untrusted source metadata instead of blocking import", async () => {
	await writeFile(
		join(root, "demo", "assets", "audio", "sources.json"),
		"{not json",
	);
	const body = await (await get("?project=demo")).json();
	expect(body.layout.audio[0].source).toBeUndefined();
	await writeFile(
		join(root, "demo", "assets", "audio", "sources.json"),
		'{"assets/audio/v1.wav":{"provider":"evil","assetId":"x","url":"javascript:bad","license":"x","licenseUrl":"https://example.com/license"}}',
	);
	expect(
		(await (await get("?project=demo")).json()).layout.audio[0].source,
	).toBeUndefined();
});

test("serves project audio and renders with their media type", async () => {
	const audio = await get("?project=demo&file=assets/audio/v1.wav");
	expect(audio.headers.get("content-type")).toBe("audio/wav");
	expect(await audio.text()).toBe("wav");
	const video = await get("?project=demo&file=renders/demo.mp4");
	expect(video.headers.get("content-type")).toBe("video/mp4");
});

test("refuses files outside the project, including through links", async () => {
	for (const file of [
		"../secret.wav",
		"assets/../../secret.wav",
		"index.html",
		"assets/audio/link.wav",
	]) {
		const response = await get(
			`?project=demo&file=${encodeURIComponent(file)}`,
		);
		expect([400, 404]).toContain(response.status);
	}
	expect((await get("?project=..")).status).toBe(400);
	expect((await get("?project=missing")).status).toBe(404);
});

test("refuses requests that do not come from a local OpenCut page", async () => {
	expect((await get("", { host: "example.com" })).status).toBe(403);
	expect((await get("", { "sec-fetch-site": "cross-site" })).status).toBe(403);
});

const post = (body: unknown, headers: Record<string, string> = {}) =>
	POST(
		new Request("http://localhost:3000/api/hyperframes", {
			method: "POST",
			headers: {
				host: "localhost:3000",
				origin: "http://localhost:3000",
				"content-type": "application/json",
				...headers,
			},
			body: JSON.stringify(body),
		}),
	);
const valid = {
	prompt: "A bouncing ball",
	provider: "openai",
	model: "gpt-6-luna",
	seconds: 10,
};

test("refuses generation from another origin or with an invalid request", async () => {
	expect((await post(valid, { origin: "http://evil.example" })).status).toBe(
		403,
	);
	for (const body of [
		{ ...valid, prompt: "" },
		{ ...valid, seconds: 600 },
		{ ...valid, provider: "kimi" },
		{ ...valid, model: "claude-haiku-5-5" },
		{ ...valid, extra: true },
		{ ...valid, seconds: 121 },
		{ ...valid, skills: ["hyperframes"] },
		{ ...valid, skills: ["../secret"] },
		{ ...valid, voice: { voiceId: "../x", modelId: "eleven_v4", speed: 1 } },
		{ ...valid, voice: { voiceId: "abc", modelId: "eleven_v4", speed: 2 } },
	]) {
		expect((await post(body)).status).toBe(400);
	}
});

test("asks for the provider key when it is not configured", async () => {
	const saved = process.env.OPENAI_API_KEY;
	delete process.env.OPENAI_API_KEY;
	const response = await post(valid);
	if (saved !== undefined) process.env.OPENAI_API_KEY = saved;
	expect(response.status).toBe(503);
	expect((await response.json()).error).toContain("OPENAI_API_KEY");
});

test("accepts a length set by the script", async () => {
	const saved = process.env.OPENAI_API_KEY;
	delete process.env.OPENAI_API_KEY;
	const response = await post({ ...valid, seconds: null });
	if (saved !== undefined) process.env.OPENAI_API_KEY = saved;
	expect(response.status).toBe(503);
});

test("asks for the ElevenLabs key when narration is requested without it", async () => {
	const saved = process.env.ELEVENLABS_API_KEY;
	const savedOpenAI = process.env.OPENAI_API_KEY;
	delete process.env.ELEVENLABS_API_KEY;
	process.env.OPENAI_API_KEY = "test";
	const response = await post({
		...valid,
		skills: ["video-storytelling", "narration"],
		voice: { voiceId: "abc123", modelId: "eleven_v4", speed: 1 },
	});
	if (saved !== undefined) process.env.ELEVENLABS_API_KEY = saved;
	if (savedOpenAI === undefined) delete process.env.OPENAI_API_KEY;
	else process.env.OPENAI_API_KEY = savedOpenAI;
	expect(response.status).toBe(503);
	expect((await response.json()).error).toContain("ELEVENLABS_API_KEY");
});
