import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { iconsProvider } from "../providers/iconify";
import type { StickerSearchResult } from "../types";
// Shape rendering loads browser-only WASM; search ordering needs no renderer.
mock.module("../providers/shapes", () => ({
	shapesProvider: { id: "shapes" },
}));
const { useStickersStore } = await import("../stickers-store");
const { browseCategory } = await import("../index");
let searchSpy: ReturnType<typeof spyOn>;
beforeEach(() => {
	useStickersStore.setState({
		searchQuery: "",
		selectedCategory: "icons",
		searchResults: null,
		browseContent: null,
		error: null,
	});
	searchSpy = spyOn(iconsProvider, "search");
});
afterEach(() => {
	searchSpy.mockRestore();
});
function deferred() {
	let resolve!: (value: StickerSearchResult) => void;
	const promise = new Promise<StickerSearchResult>((done) => {
		resolve = done;
	});
	return { promise, resolve };
}
const result = (total: number): StickerSearchResult => ({
	items: [],
	total,
	hasMore: false,
});
test("slow search cannot replace newer results", async () => {
	const first = deferred();
	searchSpy.mockReturnValueOnce(first.promise).mockResolvedValueOnce(result(2));
	const old = useStickersStore.getState().searchStickers({ query: "old" });
	await useStickersStore.getState().searchStickers({ query: "new" });
	first.resolve(result(1));
	await old;
	expect(useStickersStore.getState().searchResults?.total).toBe(2);
});
test("clearing search retains browse results", async () => {
	const first = deferred();
	searchSpy.mockReturnValueOnce(first.promise);
	const old = useStickersStore.getState().searchStickers({ query: "old" });
	await useStickersStore.getState().searchStickers({ query: "" });
	first.resolve(result(1));
	await old;
	expect(useStickersStore.getState().viewMode).toBe("browse");
	expect(useStickersStore.getState().searchResults).toBeNull();
	expect(
		useStickersStore.getState().browseContent?.sections[0].items.length,
	).toBeGreaterThan(0);
});
test("typing invalidates results before debounce fires", async () => {
	const first = deferred();
	searchSpy.mockReturnValueOnce(first.promise);
	const old = useStickersStore.getState().searchStickers({ query: "old" });
	useStickersStore.getState().setSearchQuery({ query: "new" });
	first.resolve(result(1));
	await old;
	expect(useStickersStore.getState().searchResults).toBeNull();
	expect(useStickersStore.getState().isSearching).toBe(true);
});
test("failed searches expose an error and can retry", async () => {
	searchSpy.mockRejectedValueOnce(new Error("Network unavailable"));
	await useStickersStore.getState().searchStickers({ query: "laptop" });
	expect(useStickersStore.getState().error).toBe("Network unavailable");
	searchSpy.mockResolvedValueOnce(result(1));
	await useStickersStore.getState().searchStickers({ query: "laptop" });
	expect(useStickersStore.getState().error).toBeNull();
});

test("category recents contain only that category and ignore invalid IDs", async () => {
	const result = await browseCategory({
		category: "icons",
		recentStickers: [
			"logos:simple-icons:github",
			"icons:lucide:brain",
			"invalid",
		],
	});
	expect(result.sections[0].title).toBe("Recently used");
	expect(result.sections[0].items.map((item) => item.id)).toEqual([
		"icons:lucide:brain",
	]);
});
