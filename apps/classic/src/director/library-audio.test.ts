import { expect, test } from "bun:test";
import type { MusicItem } from "@/music/types";
import { createLibraryAudioAdapter } from "./library-audio";

const target = { projectId: "p", sceneId: "s", revision: "r1" };

test("searches bundled SFX and only accepts a discovered ID", async () => {
	const added: unknown[] = [];
	const adapter = createLibraryAudioAdapter({
		target: () => target,
		add: async (...args) => {
			added.push(args);
			return { ok: true };
		},
	});
	const result = (await adapter(
		"search_sfx",
		{ query: "whoosh", category: "" },
		target,
	)) as { items: Array<{ id: string }> };
	expect(result.items.length).toBeGreaterThan(0);
	await adapter(
		"add_library_audio",
		{ audioId: result.items[0].id, startSeconds: 2 },
		target,
	);
	expect(added[0]).toBeDefined();
	await expect(
		adapter(
			"add_library_audio",
			{ audioId: "sfx-kit:not-found", startSeconds: 0 },
			target,
		),
	).rejects.toThrow("Search audio again");
	expect(added).toHaveLength(1);
});

test("rejects a result after the target revision changes", async () => {
	let current = target;
	const adapter = createLibraryAudioAdapter({
		target: () => current,
		add: async () => ({ ok: true }),
	});
	await adapter("search_sfx", { query: "whoosh", category: "" }, target);
	current = { ...target, revision: "r2" };
	await expect(
		adapter(
			"add_library_audio",
			{ audioId: "sfx-kit:whoosh-fast-hard", startSeconds: 0 },
			target,
		),
	).rejects.toThrow("changed");
});

const music: MusicItem = {
	id: "m1",
	provider: "openverse",
	title: "Calm",
	creator: "C",
	url: "https://e.com/m1",
	audioUrl: "https://e.com/m1.mp3",
	license: "CC0",
	licenseUrl: "https://e.com/cc0",
	attribution: "Calm by C",
};

const withMusicSearch = async (run: () => Promise<void>) => {
	const original = globalThis.fetch;
	globalThis.fetch = (async () =>
		Response.json({
			items: [music],
			hasMore: false,
		})) as unknown as typeof fetch;
	try {
		await run();
	} finally {
		globalThis.fetch = original;
	}
};

test("findDiscovered returns only this turn's results", async () => {
	const adapter = createLibraryAudioAdapter({
		target: () => target,
		add: async () => ({ ok: true }),
	});
	await withMusicSearch(async () => {
		adapter.beginTurn();
		expect(adapter.findDiscovered("openverse:m1")).toBeUndefined();
		await adapter(
			"search_music",
			{ provider: "openverse", query: "calm", page: 1 },
			target,
		);
		await adapter("search_sfx", { query: "whoosh", category: "" }, target);
		expect(adapter.findDiscovered("openverse:m1")).toEqual(music);
		expect(adapter.findDiscovered("sfx-kit:whoosh-fast-hard")).toBeDefined();
		expect(adapter.findDiscovered("openverse:invented")).toBeUndefined();
		adapter.beginTurn();
		expect(adapter.findDiscovered("openverse:m1")).toBeUndefined();
		expect(adapter.findDiscovered("sfx-kit:whoosh-fast-hard")).toBeUndefined();
	});
});

test("a re-save in the same turn still finds the music after the revision moved", async () => {
	let current = target;
	const adapter = createLibraryAudioAdapter({
		target: () => current,
		add: async () => ({ ok: true }),
	});
	await withMusicSearch(async () => {
		adapter.beginTurn();
		await adapter(
			"search_music",
			{ provider: "openverse", query: "calm", page: 1 },
			target,
		);
		current = { ...target, revision: "r2" };
		expect(adapter.findDiscovered("openverse:m1")).toEqual(music);
	});
});
