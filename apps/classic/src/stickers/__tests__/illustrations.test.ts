import { afterEach, expect, test } from "bun:test";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import {
	createIllustrationFile,
	getIllustration,
	ILLUSTRATIONS,
	illustrationDetails,
	illustrationsProvider,
} from "../providers/illustrations";
const nativeFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = nativeFetch;
});

test("bundles 128 distinct local illustrations with intact PNG bytes and provenance", () => {
	expect(ILLUSTRATIONS).toHaveLength(128);
	expect(new Set(ILLUSTRATIONS.map((item) => item.id)).size).toBe(128);
	expect(new Set(ILLUSTRATIONS.map((item) => item.sha256)).size).toBe(128);
	for (const item of ILLUSTRATIONS) {
		expect(item.file).toMatch(
			/^\/illustrations\/(open-peeps|humaaans)\/[a-z0-9-]+\.png$/,
		);
		const bytes = readFileSync(
			new URL(`../../../public${item.file}`, import.meta.url),
		);
		expect(
			bytes
				.subarray(0, 8)
				.equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
		).toBe(true);
		expect(createHash("sha256").update(bytes).digest("hex")).toBe(item.sha256);
		expect(Math.max(bytes.readUInt32BE(16), bytes.readUInt32BE(20))).toBe(1200);
		expect(item.sourceUrl).toMatch(/^https:\/\//);
		expect(item.sourceSha256).toMatch(/^[a-f0-9]{64}$/);
	}
});
test("browses both collections without hiding the remaining figures", async () => {
	const { sections } = await illustrationsProvider.browse({});
	expect(sections.map((section) => section.items.length)).toEqual([92, 36]);
	const preview = await illustrationsProvider.browse({
		options: { limit: 12 },
	});
	expect(preview.sections.map((section) => section.items.length)).toEqual([
		12, 12,
	]);
});
test("searches collection and pose together, trims whitespace and reports totals", async () => {
	const result = await illustrationsProvider.search({
		query: "  HUMAAANS standing ",
		options: { limit: 10 },
	});
	expect(result.total).toBe(24);
	expect(result.items).toHaveLength(10);
	expect(result.hasMore).toBe(true);
	expect(
		result.items.every((item) =>
			item.id.startsWith("illustrations:humaaans:standing-"),
		),
	).toBe(true);
	expect(
		(await illustrationsProvider.search({ query: "open peeps sitting" })).total,
	).toBe(14);
	expect((await illustrationsProvider.search({ query: "scenes" })).total).toBe(
		4,
	);
	expect(
		(await illustrationsProvider.search({ query: "nonexistent-term" })).items,
	).toEqual([]);
});
test("resolves only manifest entries and preserves collection licences", () => {
	expect(illustrationDetails("illustrations:open-peeps:busts-44").license).toBe(
		"CC0 1.0",
	);
	expect(illustrationDetails("illustrations:humaaans:sitting-1").license).toBe(
		"CC BY 4.0",
	);
	expect(
		illustrationsProvider.resolveUrl({
			stickerId: "illustrations:humaaans:sitting-1",
		}),
	).toBe("/illustrations/humaaans/sitting-1.png");
	for (const id of [
		"illustrations:../../secret",
		"humaaans:sitting-1",
		"illustrations:humaaans:unknown",
	])
		expect(() => getIllustration(id)).toThrow();
});
test("imports local PNG bytes and rejects missing or invalid files", async () => {
	const asset = getIllustration("illustrations:humaaans:sitting-1");
	const bytes = readFileSync(
		new URL(`../../../public${asset.file}`, import.meta.url),
	);
	globalThis.fetch = (async (url: Parameters<typeof fetch>[0]) => {
		expect(url).toBe(asset.file);
		return new Response(bytes);
	}) as unknown as typeof fetch;
	const file = await createIllustrationFile("illustrations:humaaans:sitting-1");
	expect(file.name).toBe("humaaans-sitting-1.png");
	expect(file.type).toBe("image/png");
	expect(file.size).toBe(bytes.length);
	globalThis.fetch = (async () =>
		new Response("missing", { status: 404 })) as unknown as typeof fetch;
	await expect(
		createIllustrationFile("illustrations:humaaans:sitting-1"),
	).rejects.toThrow("Could not load");
	globalThis.fetch = (async () =>
		new Response("<html>not an image</html>")) as unknown as typeof fetch;
	await expect(
		createIllustrationFile("illustrations:humaaans:sitting-1"),
	).rejects.toThrow("invalid");
});
