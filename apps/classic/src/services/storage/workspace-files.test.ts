import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileWorkspace } from "./workspace-files";

let directory: string;
beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "opencut-workspace-test-"));
});
afterEach(async () => {
	await rm(directory, { recursive: true, force: true });
});
test("records persist across fresh server instances and stale writes/deletes preserve the saved version", async () => {
	const first = new FileWorkspace(directory),
		second = new FileWorkspace(directory);
	const revision = await first.set("projects", "p", "missing", {
		name: "Original",
	});
	expect((await second.get("projects", "p"))?.value).toEqual({
		name: "Original",
	});
	expect(await second.list("projects")).toEqual(["p"]);
	const next = await second.set("projects", "p", revision, { name: "Newer" });
	await expect(
		first.set("projects", "p", revision, { name: "Stale" }),
	).rejects.toThrow("changed");
	await expect(first.remove("projects", "p", revision)).rejects.toThrow(
		"changed",
	);
	expect((await first.get("projects", "p"))?.value).toEqual({ name: "Newer" });
	await second.remove("projects", "p", next);
	expect(await first.get("projects", "p")).toBeNull();
});
test("two simultaneous write-ahead claims allow only one generation owner", async () => {
	const stores = [new FileWorkspace(directory), new FileWorkspace(directory)];
	const results = await Promise.allSettled(
		stores.map((store) =>
			store.set("director", "voice-job", "missing", "GENERATING"),
		),
	);
	expect(results.filter((item) => item.status === "fulfilled")).toHaveLength(1);
	expect(results.filter((item) => item.status === "rejected")).toHaveLength(1);
	expect((await stores[0].get("director", "voice-job"))?.value).toBe(
		"GENERATING",
	);
});
test("media bytes and file metadata survive reopening without browser blob URLs", async () => {
	const store = new FileWorkspace(directory),
		namespace = "media-files-project1";
	const bytes = new Uint8Array([0, 1, 2, 255]);
	const revision = await store.setFile(
		namespace,
		"audio",
		"missing",
		new Blob([bytes]).stream(),
		{ name: "Voice ♥.wav", type: "audio/wav", lastModified: 42 },
	);
	const reopened = new FileWorkspace(directory),
		record = await reopened.get(namespace, "audio");
	if (!record) throw new Error("Missing saved media record");
	const response = await reopened.fileResponse(namespace, record);
	expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes);
	expect(response.headers.get("Content-Type")).toBe("audio/wav");
	expect(decodeURIComponent(response.headers.get("X-File-Name") ?? "")).toBe(
		"Voice ♥.wav",
	);
	await expect(
		store.setFile(
			namespace,
			"audio",
			revision,
			new Blob(["overwrite"]).stream(),
			{ name: "other", type: "audio/wav", lastModified: 0 },
		),
	).rejects.toThrow("overwritten");
	await reopened.remove(namespace, "audio", revision);
	expect(await reopened.list(namespace)).toEqual([]);
	expect(await readdir(join(directory, namespace))).toEqual([]);
});
test("failed uploads leave no accepted record and release the write lock", async () => {
	const store = new FileWorkspace(directory),
		namespace = "media-files-project1";
	const stream = new ReadableStream<Uint8Array>({
		start(controller) {
			controller.enqueue(new Uint8Array([1]));
			controller.error(new Error("disconnected"));
		},
	});
	await expect(
		store.setFile(namespace, "bad", "missing", stream, {
			name: "bad.wav",
			type: "audio/wav",
			lastModified: 0,
		}),
	).rejects.toThrow();
	expect(await store.get(namespace, "bad")).toBeNull();
	expect(await readdir(join(directory, namespace))).toEqual([]);
});
test("invalid collections cannot escape the workspace and corrupt records cannot be overwritten", async () => {
	const store = new FileWorkspace(directory);
	await expect(store.set("../outside", "p", "missing", {})).rejects.toThrow(
		"collection",
	);
	await store.set("director", "../literal-key", "missing", "saved");
	expect(await store.list("director")).toEqual(["../literal-key"]);
	const file = (await readdir(join(directory, "director"))).find((name) =>
		name.endsWith(".json"),
	);
	if (!file) throw new Error("Missing saved record file");
	await writeFile(join(directory, "director", file), "corrupt");
	await expect(store.get("director", "../literal-key")).rejects.toThrow();
	await expect(
		store.set("director", "../literal-key", "missing", "replacement"),
	).rejects.toThrow();
	expect(await readFile(join(directory, "director", file), "utf8")).toBe(
		"corrupt",
	);
});
