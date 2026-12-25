import { expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { searchSfxKit, sfxCategories } from "@/sfx-kit/catalogue";
import {
	MORE_SOUND_CATEGORIES,
	SOUND_CATEGORY_TAGS,
	soundsInCategory,
	STARTER_AUDIO,
	startersFirst,
} from "../audio-groups";
import {
	libraryVisuals,
	loadAudio,
	loadEmoji,
	searchLibrary,
	visualsOf,
} from "../catalogue";
import { pageProblem, sha256 } from "../import";
import { LICENSE_URLS } from "../types";

test("every item has an id of its own, a name and an accepted licence", async () => {
	const all = [
		...libraryVisuals,
		...(await loadAudio("sound")),
		...(await loadAudio("music")),
		...(await loadEmoji()),
	];
	expect(new Set(all.map((item) => item.id)).size).toBe(all.length);
	for (const item of all)
		if (!item.name || !(item.license in LICENSE_URLS)) throw new Error(item.id);
});

test("every saved page is the one we checked, and stays inside", () => {
	const folder = join(import.meta.dir, "..", "pages");
	const pages = libraryVisuals.filter((item) => "page" in item);
	expect(pages.length).toBeGreaterThan(200);
	for (const item of pages) {
		const name = item.id.replace("/", "-");
		const html = readFileSync(join(folder, `${name}.html`), "utf8");
		if (sha256(html) !== item.page || pageProblem(html))
			throw new Error(item.id);
		if (
			!existsSync(
				join(import.meta.dir, "../../../public/openfilm", `${name}.jpg`),
			)
		)
			throw new Error(`${item.id} has no poster`);
	}
});

test("search needs every word and puts the closest name first", () => {
	const items = [
		{ name: "Long whoosh", tags: ["air"] },
		{ name: "Whoosh", tags: ["air", "soft"] },
		{ name: "Rain", tags: ["whoosh"] },
	];
	expect(searchLibrary(items, "whoosh").map(({ name }) => name)).toEqual([
		"Whoosh",
		"Long whoosh",
		"Rain",
	]);
	expect(searchLibrary(items, "soft whoosh")).toHaveLength(1);
	expect(visualsOf("filter")).toHaveLength(66);
});

test("the starters come first and nothing is lost", async () => {
	for (const kind of ["sound", "music"] as const) {
		const items = await loadAudio(kind);
		const sorted = startersFirst(items);
		expect(sorted).toHaveLength(items.length);
		expect(
			sorted.slice(0, STARTER_AUDIO[kind].length).map((i) => i.id),
		).toEqual(STARTER_AUDIO[kind]);
	}
});

test("library sounds join real categories, and every new category has sounds", async () => {
	const items = await loadAudio("sound");
	const ids = [...sfxCategories, ...MORE_SOUND_CATEGORIES].map(({ id }) => id);
	expect(new Set(ids).size).toBe(ids.length);
	for (const id of Object.keys(SOUND_CATEGORY_TAGS)) {
		expect(ids).toContain(id);
		expect(soundsInCategory(items, id).length).toBeGreaterThan(5);
	}
	for (const { id } of MORE_SOUND_CATEGORIES)
		expect(SOUND_CATEGORY_TAGS[id]).toBeDefined();
});

test("the sounds the editor already had are all still there", () => {
	expect(searchSfxKit("", "")).toHaveLength(320);
	expect(sfxCategories).toHaveLength(28);
});
