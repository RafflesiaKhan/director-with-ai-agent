/**
 * Copies OpenFilm's own library lists into src/openfilm-library, checked and with licences.
 *
 *   bun scripts/import-openfilm-library.ts
 *
 * Read the printed changes and look at new pages before committing: pages are code.
 */
import { existsSync } from "node:fs";
import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
	audioRow,
	checked,
	describeChanges,
	emojiRow,
	pageProblem,
	refusal,
	type SourceItem,
	toAudio,
	toClipMotion,
	toEmoji,
	toFilter,
	toMove,
	toPage,
	toTextMotion,
	toTextStyle,
} from "../src/openfilm-library/import";
import type {
	LibraryAudio,
	LibraryEmoji,
	LibraryPageKind,
	LibraryVisual,
} from "../src/openfilm-library/types";

const SITE = "https://openfilm.dev/library/community";
const ROOT = join(import.meta.dir, "..");
const LIBRARY = join(ROOT, "src", "openfilm-library");
const POSTERS = join(ROOT, "public", "openfilm");

async function get(url: string) {
	const response = await fetch(url, {
		headers: { "User-Agent": "Mozilla/5.0 (library import)" },
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok) throw new Error(`${response.status} for ${url}`);
	return new Uint8Array(await response.arrayBuffer());
}
const blob = async (sha: string, name: string) =>
	checked(await get(`${SITE}/v1/blobs/${sha}`), sha, name);
const decode = (data: Uint8Array) => new TextDecoder().decode(data);
const fileName = (id: string) => id.replace("/", "-");
const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);

const packs = JSON.parse(decode(await get(`${SITE}/v2/catalog.json`)))
	.packs as { id: string; shard: { sha256: string } }[];
const left: string[] = [];

async function pack(name: string): Promise<SourceItem[]> {
	const entry = packs.find(({ id }) => id === `openfilm/${name}`);
	if (!entry) throw new Error(`The ${name} pack is gone.`);
	const list = JSON.parse(
		decode(
			checked(
				await get(`${SITE}/v2/shards/${entry.shard.sha256}.json`),
				entry.shard.sha256,
				name,
			),
		),
	).items as SourceItem[] | Record<string, SourceItem>;
	return (Array.isArray(list) ? list : Object.values(list)).filter((item) => {
		const reason = refusal(item);
		if (reason) left.push(`${item.id}: ${reason}`);
		return !reason;
	});
}
function convert<T>(items: SourceItem[], to: (item: SourceItem) => T | null) {
	return items.flatMap((item) => {
		const result = to(item);
		if (!result) left.push(`${item.id}: no matching setting, or we have it`);
		return result ? [result] : [];
	});
}
async function audio(names: string[], kind: LibraryAudio["kind"]) {
	const lists = await Promise.all(names.map(pack));
	return convert(lists.flat(), (item) => toAudio(item, kind)).sort(byId);
}

const pages = new Map<string, Uint8Array>();
const posters = new Map<string, Uint8Array>();
async function pageItems(names: string[], kind: LibraryPageKind) {
	const items = (await Promise.all(names.map(pack)))
		.flat()
		.filter((item) => item.src);
	const results: LibraryVisual[] = [];
	for (let start = 0; start < items.length; start += 12)
		await Promise.all(
			items.slice(start, start + 12).map(async (item) => {
				const file = item.files[`files/${item.src}`];
				const [html, saved, poster] = await Promise.all([
					blob(file.sha256, item.id),
					blob(item.files["saved.json"].sha256, item.id),
					blob(item.files["poster.jpg"].sha256, item.id),
				]);
				const problem = pageProblem(decode(html));
				const page =
					!problem && (await toPage(item, kind, decode(html), decode(saved)));
				if (!page) {
					left.push(`${item.id}: ${problem ?? "incomplete"}`);
					return;
				}
				pages.set(`${fileName(item.id)}.html`, html);
				posters.set(`${fileName(item.id)}.jpg`, poster);
				results.push(page);
			}),
		);
	return results;
}

const [
	sounds,
	music,
	emoji,
	clipMotions,
	moves,
	textStyles,
	textMotions,
	filters,
	...pageLists
] = await Promise.all([
	audio(["sounds-editing", "sounds-foley", "sounds-nature"], "sound"),
	audio(["music-everyday", "music-film"], "music"),
	pack("emoji").then((items) =>
		convert<LibraryEmoji>(items, toEmoji).sort(byId),
	),
	pack("clip-motions").then((items) => convert(items, toClipMotion)),
	pack("transitions-basic").then((items) =>
		convert(
			items.filter((item) => item.motion),
			toMove,
		),
	),
	pack("word-art").then((items) => convert(items, toTextStyle)),
	pack("text-motions").then((items) => convert(items, toTextMotion)),
	Promise.all(["filters-basic", "filters-style"].map(pack)).then((lists) =>
		convert(lists.flat(), toFilter),
	),
	pageItems(["transitions-basic", "transitions-style"], "transition"),
	pageItems(["text-templates"], "title"),
	pageItems(["effects-mood", "effects-style"], "overlay"),
	pageItems(["stickers"], "sticker"),
]);
const visuals: LibraryVisual[] = [
	...clipMotions,
	...moves,
	...textStyles,
	...textMotions,
	...filters,
	...pageLists.flat(),
].sort(byId);

const data = join(LIBRARY, "data");
const read = async (name: string) =>
	existsSync(join(data, name)) ? await Bun.file(join(data, name)).json() : [];
const rowIds = (rows: unknown[][]) =>
	rows.map((row) => ({ id: String(row[0]), row }));
async function save(
	name: string,
	rows: unknown[],
	list: (value: never) => { id: string }[],
) {
	const change = describeChanges(
		list((await read(name)) as never),
		list(rows as never),
	);
	console.log(
		`${name}: ${rows.length} items, ${change.added.length} added, ${change.changed.length} changed, ${change.removed.length} removed`,
	);
	for (const [word, ids] of Object.entries(change))
		if (ids.length && ids.length <= 40) console.log(`  ${word}: ${ids.join(", ")}`);
	await writeFile(
		join(data, name),
		`[\n${rows.map((row) => JSON.stringify(row)).join(",\n")}\n]\n`,
	);
}
async function saveFiles(folder: string, files: Map<string, Uint8Array>) {
	await mkdir(folder, { recursive: true });
	for (const name of await readdir(folder))
		if (/\.(html|jpg)$/.test(name) && !files.has(name))
			await rm(join(folder, name));
	for (const [name, content] of files)
		await writeFile(join(folder, name), content);
}

await mkdir(data, { recursive: true });
await save("sounds.json", sounds.map(audioRow), rowIds);
await save("music.json", music.map(audioRow), rowIds);
await save("emoji.json", emoji.map(emojiRow), rowIds);
await save("visuals.json", visuals, (value) => value);
await saveFiles(join(LIBRARY, "pages"), pages);
await saveFiles(POSTERS, posters);
console.log(`Left out ${left.length}:\n  ${left.sort().join("\n  ")}`);
