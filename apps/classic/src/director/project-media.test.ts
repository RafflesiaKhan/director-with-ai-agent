import { expect, test, mock } from "bun:test";
import type { MediaAsset } from "@/media/types";
import { createProjectMediaAdapter } from "./project-media";
function fixture() {
	let projectId = "p",
		revision = "r";
	const target = () => ({ projectId, sceneId: "s", revision });
	const assets: MediaAsset[] = Array.from({ length: 30 }, (_, i) => ({
		id: `a${i}`,
		name: `Bird ${i}`,
		type: "audio",
		duration: 2.75,
		file: new File(["sound"], "bird.wav"),
		source: {
			provider: "existing",
			assetId: `source${i}`,
			url: "https://example.test/audio",
			license: "CC0",
			licenseUrl: "https://example.test/license",
			attribution: "Original credit",
		},
	}));
	const insert = mock(
		(
			_asset: MediaAsset,
			_input: {
				mediaId: string;
				startSeconds: number;
				imageSeconds: number | null;
			},
			_seconds: number,
		) => ({ elementId: "new", undoable: true }),
	);
	const run = createProjectMediaAdapter({
		target,
		assets: () => assets,
		insert,
	});
	const search = (offset = 0) =>
		run(
			"search_project_media",
			{ query: "bird", type: "audio", offset },
			target(),
		);
	const add = () =>
		run(
			"add_project_media",
			{ mediaId: "a25", startSeconds: 4, imageSeconds: null },
			target(),
		);
	return {
		assets,
		insert,
		run,
		target,
		search,
		add,
		switchProject: () => {
			projectId = "other";
		},
		change: () => {
			revision = "r2";
		},
	};
}
test("search pages past the bounded project snapshot and preserves provenance without claiming content inspection", () => {
	const f = fixture();
	const first = f.search();
	expect(first).toMatchObject({
		total: 30,
		nextOffset: 24,
		items: expect.arrayContaining([
			expect.objectContaining({
				mediaId: "a0",
				seconds: 2.75,
				available: true,
				source: expect.objectContaining({
					license: "CC0",
					attribution: "Original credit",
				}),
			}),
		]),
	});
	expect(() => f.add()).toThrow("Search");
	expect(f.search(24)).toMatchObject({
		nextOffset: null,
		items: expect.arrayContaining([
			expect.objectContaining({ mediaId: "a24" }),
		]),
	});
	expect(f.add()).toEqual({ elementId: "new", undoable: true });
	expect(f.insert.mock.calls[0]).toEqual([
		f.assets[25],
		{ mediaId: "a25", startSeconds: 4, imageSeconds: null },
		2.75,
	]);
	expect(f.assets).toHaveLength(30);
});
test("unknown, removed, replaced and changed assets require discovery again; discovery is project scoped", () => {
	const f = fixture();
	f.search(24);
	f.assets[25].duration = 3;
	expect(() => f.add()).toThrow("Search");
	f.search(24);
	f.assets[25] = { ...f.assets[25] };
	expect(() => f.add()).toThrow("Search");
	f.search(24);
	f.switchProject();
	expect(() => f.add()).toThrow("Search");
	f.search(24);
	f.assets.splice(25, 1);
	expect(() => f.add()).toThrow("Search");
	expect(f.insert).not.toHaveBeenCalled();
});
test("reuse refuses invalid source duration, temporary files and implicit trimming", () => {
	const f = fixture();
	for (const duration of [undefined, NaN, Infinity, 0, -1, 601]) {
		f.assets[25].duration = duration;
		f.search(24);
		expect(() => f.add()).toThrow("measured");
	}
	f.assets[25].duration = 3;
	f.search(24);
	expect(() =>
		f.run(
			"add_project_media",
			{ mediaId: "a25", startSeconds: 0, imageSeconds: 1 },
			f.target(),
		),
	).toThrow("Trimming");
	f.assets[25].ephemeral = true;
	f.search(24);
	expect(() => f.add()).toThrow("temporary");
	f.assets[25].ephemeral = false;
	f.assets[25].file = new File([], "empty");
	f.search(24);
	expect(() => f.add()).toThrow("unavailable");
	expect(f.insert).not.toHaveBeenCalled();
});
test("image reuse needs explicit duration; cancellation and changed targets cannot insert", () => {
	const f = fixture();
	f.assets[25].type = "image";
	f.run(
		"search_project_media",
		{ query: "Bird 25", type: "image", offset: 0 },
		f.target(),
	);
	expect(() => f.add()).toThrow("imageSeconds");
	f.run(
		"add_project_media",
		{ mediaId: "a25", startSeconds: 4, imageSeconds: 5 },
		f.target(),
	);
	expect(f.insert.mock.calls[0][2]).toBe(5);
	const old = f.target();
	f.change();
	expect(() =>
		f.run(
			"add_project_media",
			{ mediaId: "a25", startSeconds: 4, imageSeconds: 5 },
			old,
		),
	).toThrow("changed");
	const abort = new AbortController();
	abort.abort();
	expect(() =>
		f.run(
			"search_project_media",
			{ query: "", type: "all", offset: 0 },
			f.target(),
			abort.signal,
		),
	).toThrow();
	expect(f.insert).toHaveBeenCalledTimes(1);
});
