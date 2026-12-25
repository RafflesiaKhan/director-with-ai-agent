import { expect, test } from "bun:test";
import {
	editorToolSchemas,
	editorTools,
	isEditorReadTool,
	validateEditorTool,
} from "@/director/editor-tool-contract";
import { LICENSE_URLS } from "../types";
import {
	findLibraryItem,
	LIBRARY_KINDS,
	pageTexts,
	searchLibraryItems,
} from "../search";
import { visualsOf } from "../catalogue";

test("every kind can be listed, and each result can be found again to add it", async () => {
	for (const kind of LIBRARY_KINDS) {
		const { items, total } = await searchLibraryItems({
			kind,
			query: "",
			maxSeconds: null,
		});
		expect(total).toBeGreaterThan(10);
		expect(items).toHaveLength(12);
		for (const { itemId, license } of items) {
			expect((await findLibraryItem(itemId))?.kind).toBe(kind);
			expect(license in LICENSE_URLS).toBe(true);
		}
	}
});

test("a length limit and plain words narrow the results", async () => {
	const { items } = await searchLibraryItems({
		kind: "sound",
		query: "whoosh",
		maxSeconds: 2,
	});
	expect(items.length).toBeGreaterThan(3);
	for (const item of items) {
		expect((item as { seconds: number }).seconds).toBeLessThanOrEqual(2);
		expect(`${item.name} ${item.tags.join(" ")}`.toLowerCase()).toContain(
			"whoosh",
		);
	}
});

test("new words go to the page part they name, and a wrong name is refused", () => {
	const page = visualsOf("title").find(({ id }) => id === "text/lower-simple");
	if (!page) throw new Error("missing");
	const [first] = page.texts;
	expect(pageTexts(page, [{ name: first.name, text: "Nafi" }])).toEqual({
		[first.at]: "Nafi",
	});
	expect(() => pageTexts(page, [{ name: "Nope", text: "x" }])).toThrow(
		"no words called",
	);
});

test("the Director gets strict tools: searching only reads, adding is an edit", () => {
	const names = editorTools.map(({ name }) => name);
	expect(names).toContain("search_library");
	expect(names).toContain("add_library_item");
	// What it had before is still there.
	for (const name of ["search_sfx", "add_library_audio", "add_sticker"])
		expect(names).toContain(name);
	expect(isEditorReadTool("search_library")).toBe(true);
	expect(isEditorReadTool("add_library_item")).toBe(false);
	const call = {
		itemId: "filter/bw",
		startSeconds: null,
		seconds: null,
		clipIds: ["a"],
		words: null,
	};
	expect(validateEditorTool("add_library_item", call)).toBe(true);
	expect(validateEditorTool("add_library_item", { ...call, x: 1 })).toBe(false);
	expect(
		editorToolSchemas.search_library.safeParse({
			kind: "crossfade",
			query: "",
			maxSeconds: null,
		}).success,
	).toBe(false);
});
