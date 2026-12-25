import { afterEach, beforeEach, expect, mock, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET, PUT, DELETE } from "./route";
import {
	LocalWorkspaceAdapter,
	LocalWorkspaceFiles,
} from "@/services/storage/local-workspace";
import { createTaskStore, runJournaledTool } from "@/director/task-store";
import {
	readGenerationJob,
	saveGenerationJob,
	voiceJobSchema,
} from "@/director/generation-state";

let directory: string, previous: string | undefined;
const originalFetch = globalThis.fetch;
beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "opencut-api-test-"));
	previous = process.env.OPENCUT_WORKSPACE_DIR;
	process.env.OPENCUT_WORKSPACE_DIR = directory;
});
afterEach(async () => {
	globalThis.fetch = originalFetch;
	if (previous === undefined) delete process.env.OPENCUT_WORKSPACE_DIR;
	else process.env.OPENCUT_WORKSPACE_DIR = previous;
	await rm(directory, { recursive: true, force: true });
});
function request(
	method: string,
	namespace = "director",
	key?: string,
	value?: unknown,
	headers: Record<string, string> = {},
) {
	const query = new URLSearchParams({ namespace });
	if (key !== undefined) query.set("key", key);
	return new Request(`http://localhost:3101/api/local-workspace?${query}`, {
		method,
		headers: {
			host: "localhost:3101",
			origin: "http://localhost:3101",
			"X-OpenCut-Workspace": "1",
			"Content-Type": "application/json",
			"If-Match": "missing",
			...headers,
		},
		...(value === undefined ? {} : { body: JSON.stringify(value) }),
	});
}
function useRouteFetch() {
	globalThis.fetch = (async (
		url: string | URL | Request,
		init?: RequestInit,
	) => {
		const req = new Request(new URL(String(url), "http://localhost:3101"), {
			...init,
			headers: {
				...init?.headers,
				host: "localhost:3101",
				origin: "http://localhost:3101",
			},
		});
		return req.method === "PUT"
			? PUT(req)
			: req.method === "DELETE"
				? DELETE(req)
				: GET(req);
	}) as typeof fetch;
}
test("workspace route refuses foreign hosts/origins, simple requests and invalid collections", async () => {
	const invalidHeaders: Record<string, string>[] = [
		{ host: "example.com" },
		{ origin: "https://evil.example" },
		{ "sec-fetch-site": "cross-site" },
		{ "X-OpenCut-Workspace": "" },
		{ origin: "" },
	];
	for (const headers of invalidHeaders)
		expect(
			(await PUT(request("PUT", "director", "job", "value", headers))).status,
		).toBe(403);
	expect((await GET(request("GET", "../escape"))).status).toBe(400);
	expect(
		(await PUT(request("PUT", "projects", "p", { metadata: { id: "other" } })))
			.status,
	).toBe(400);
	expect(
		(await PUT(request("PUT", "director", "job", { invalid: true }))).status,
	).toBe(400);
});
test("independent browser adapters share disk records and reject stale writes without falling back", async () => {
	useRouteFetch();
	const codex = new LocalWorkspaceAdapter<string>("director"),
		chrome = new LocalWorkspaceAdapter<string>("director");
	expect(await codex.get("job")).toBeNull();
	expect(await chrome.get("job")).toBeNull();
	await codex.set("job", "GENERATING");
	await expect(chrome.set("job", "GENERATING")).rejects.toThrow(
		"another editor",
	);
	expect(await chrome.get("job")).toBe("GENERATING");
	await codex.set("job", "READY");
	await expect(chrome.set("job", "stale")).rejects.toThrow("another editor");
	expect(await new LocalWorkspaceAdapter<string>("director").get("job")).toBe(
		"READY",
	);
});
test("Director conversation and uncertain operations persist on disk across clients without replay", async () => {
	useRouteFetch();
	const storage = () => {
		const adapter = new LocalWorkspaceAdapter<string>("director");
		return {
			getItem: (key: string) => adapter.get(key),
			setItem: (key: string, value: string) => adapter.set(key, value),
			keys: () => adapter.list(),
		};
	};
	const first = createTaskStore(storage(), "project1"),
		task = await first.start({
			question: "Create a scene",
			sceneId: "scene1",
			model: "Test",
			provider: "openai",
			modelId: "test",
		});
	const call = {
		id: crypto.randomUUID(),
		name: "create_scenes",
		args: {},
		target: { projectId: "project1", sceneId: "scene1", revision: "r1" },
	};
	await first.beforeTool(task.id, call);
	const second = createTaskStore(storage(), "project1");
	expect((await second.list())[0].question).toBe("Create a scene");
	let calls = 0;
	await expect(
		runJournaledTool(
			second,
			task.id,
			call,
			new AbortController().signal,
			() => {
				calls++;
				return { target: call.target };
			},
		),
	).rejects.toThrow("unconfirmed");
	expect(calls).toBe(0);
	const key = "opencut-voice:v1:project1:scene1:1:story1";
	await saveGenerationJob(
		key,
		{
			status: "UNCONFIRMED",
			text: "Hello",
			engine: "omnivoice",
			voice: "default",
		},
		storage(),
	);
	expect(await readGenerationJob(key, voiceJobSchema, storage())).toMatchObject(
		{ status: "UNCONFIRMED" },
	);
});
test("workspace rejects oversized JSON and supplies disk capacity without credentials", async () => {
	const response = await PUT(
		request("PUT", "director", "job", "x".repeat(16 * 1024 * 1024)),
	);
	expect(response.status).toBe(413);
	const capacity = await GET(
		new Request("http://localhost:3101/api/local-workspace?capacity", {
			headers: { host: "localhost:3101", "X-OpenCut-Workspace": "1" },
		}),
	);
	expect((await capacity.json()).availableBytes).toBeGreaterThan(0);
});

test("file adapters import, reload and delete media through the real route", async () => {
	useRouteFetch();
	const first = new LocalWorkspaceFiles("media-files-browsercheck"),
		second = new LocalWorkspaceFiles("media-files-browsercheck");
	const file = new File([new Uint8Array([0, 1, 255])], "voice.wav", {
		type: "audio/wav",
		lastModified: 42,
	});
	await first.set("audio", file);
	const loaded = await second.get("audio");
	if (!loaded) throw new Error("Saved file is missing");
	expect(loaded.name).toBe("voice.wav");
	expect(loaded.lastModified).toBe(42);
	expect(loaded.type).toBe("audio/wav");
	expect(new Uint8Array(await loaded.arrayBuffer())).toEqual(
		new Uint8Array([0, 1, 255]),
	);
	await expect(second.set("audio", file)).rejects.toThrow("preserved");
	await second.remove("audio");
	expect(await first.list()).toEqual([]);
});

test("overlapping saves in one editor serialize while independent editors still conflict", async () => {
	useRouteFetch();
	const editor = new LocalWorkspaceAdapter<string>("director");
	await Promise.all([
		editor.set("same", "first"),
		editor.set("same", "second"),
	]);
	expect(await new LocalWorkspaceAdapter<string>("director").get("same")).toBe(
		"second",
	);
});

test("rapid import, undo and redo persist the final file and metadata in order", async () => {
	// This storage regression does not exercise Bun's unsupported browser WASM module.
	mock.module("opencut-wasm", () => ({
		TICKS_PER_SECOND: () => 1000,
		mediaTimeFromSeconds: () => 0,
		mediaTimeToSeconds: () => 0,
		lastFrameTime: () => 0,
		parseTimecode: () => 0,
		roundToFrame: () => 0,
		snappedSeekTime: () => 0,
	}));
	const { StorageService } = await import("@/services/storage/service");
	useRouteFetch();
	const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
	Object.defineProperty(globalThis, "window", {
		configurable: true,
		value: { location: { hostname: "localhost" } },
	});
	try {
		const service = new StorageService();
		const file = new File(["gif bytes"], "overlay.gif", { type: "image/gif" });
		const mediaAsset = {
			id: "overlay",
			name: file.name,
			type: "image" as const,
			file,
		};
		const projectId = "rapid-undo";
		await Promise.all([
			service.saveMediaAsset({ projectId, mediaAsset }),
			service.deleteMediaAsset({ projectId, id: mediaAsset.id }),
			service.saveMediaAsset({ projectId, mediaAsset }),
		]);
		const reopened = await service.loadMediaAsset({
			projectId,
			id: mediaAsset.id,
		});
		expect(reopened?.name).toBe(file.name);
		expect(await reopened?.file.text()).toBe("gif bytes");
		await expect(
			new StorageService().saveMediaAsset({ projectId, mediaAsset }),
		).rejects.toThrow("preserved");
	} finally {
		if (originalWindow)
			Object.defineProperty(globalThis, "window", originalWindow);
		else Reflect.deleteProperty(globalThis, "window");
	}
});
