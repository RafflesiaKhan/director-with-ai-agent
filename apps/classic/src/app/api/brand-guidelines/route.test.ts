import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { GET, PUT } from "./route";
import { humanPerspectiveGuideline } from "@/brand-guidelines/seeds";

let directory: string | undefined;
afterEach(async () => {
	if (directory) await rm(directory, { recursive: true, force: true });
	delete process.env.OPENCUT_WORKSPACE_DIR;
});

test("guideline API uses the local guard and bounded JSON reader", async () => {
	directory = await mkdtemp(join(tmpdir(), "opencut-guideline-route-test-"));
	process.env.OPENCUT_WORKSPACE_DIR = directory;
	const draft = {
		...humanPerspectiveGuideline,
		id: "stickman-test",
		status: "draft",
		revision: 0,
	} as const;
	const saved = await PUT(
		new Request("http://localhost:3101/api/brand-guidelines", {
			method: "PUT",
			headers: {
				host: "localhost:3101",
				origin: "http://localhost:3101",
				"X-OpenCut-Workspace": "1",
				"If-Match": "missing",
			},
			body: JSON.stringify(draft),
		}),
	);
	expect(saved.status).toBe(200);
	const response = await GET(
		new Request("http://localhost:3101/api/brand-guidelines?id=stickman-test", {
			headers: {
				host: "localhost:3101",
				origin: "http://localhost:3101",
				"X-OpenCut-Workspace": "1",
			},
		}),
	);
	expect(response.status).toBe(200);
	expect((await response.json()).revision).toBe(0);
	const rejected = await PUT(
		new Request("http://localhost:3101/api/brand-guidelines", {
			method: "PUT",
			headers: { host: "evil.example", "X-OpenCut-Workspace": "1" },
			body: JSON.stringify(draft),
		}),
	);
	expect(rejected.status).toBe(403);
});

test("hosted reads return a bundled seed at its pinned revision", async () => {
	const response = await GET(
		new Request(
			"https://editor.example/api/brand-guidelines?id=human-perspective&revision=1",
			{ headers: { host: "editor.example" } },
		),
	);
	expect(response.status).toBe(200);
	expect((await response.json()).id).toBe("human-perspective");
	const missing = await GET(
		new Request(
			"https://editor.example/api/brand-guidelines?id=human-perspective&revision=2",
			{ headers: { host: "editor.example" } },
		),
	);
	expect(missing.status).toBe(404);
});
