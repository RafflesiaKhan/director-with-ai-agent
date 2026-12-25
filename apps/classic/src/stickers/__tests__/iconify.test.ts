import { afterEach, expect, spyOn, test } from "bun:test";
import {
	createIconifyProvider,
	iconsProvider,
	getIconDetails,
	iconSvgUrl,
} from "../providers/iconify";
import { logosProvider } from "../providers/logos";
const originalFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = originalFetch;
});

test("browses icons and logos without network", async () => {
	const fetchSpy = spyOn(globalThis, "fetch");
	const icons = await iconsProvider.browse({ options: { limit: 3 } });
	const logos = await logosProvider.browse({ options: { limit: 12 } });
	expect(icons.sections[0].items).toHaveLength(3);
	expect(logos.sections[0].items[0].id).toBe("logos:simple-icons:github");
	expect(fetchSpy).not.toHaveBeenCalled();
	fetchSpy.mockRestore();
});
test("encodes search and restricts collections", async () => {
	const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		Response.json({
			icons: ["lucide:laptop", "simple-icons:github"],
			total: 5,
		}),
	);
	const result = await iconsProvider.search({
		query: "laptop & code",
		options: { limit: 10 },
	});
	const url = new URL(String(fetchSpy.mock.calls[0][0]));
	expect(url.searchParams.get("query")).toBe("laptop & code");
	expect(url.searchParams.get("prefixes")).toBe("lucide,mdi");
	expect(result.items.map((item) => item.id)).toEqual(["icons:lucide:laptop"]);
	expect(result.hasMore).toBe(true);
	fetchSpy.mockRestore();
});
test("reports service failures and malformed results", async () => {
	const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		new Response("", { status: 429 }),
	);
	await expect(iconsProvider.search({ query: "laptop" })).rejects.toThrow(
		"HTTP 429",
	);
	fetchSpy.mockResolvedValue(Response.json({ icons: [7], total: 1 }));
	await expect(iconsProvider.search({ query: "laptop" })).rejects.toThrow(
		"invalid search result",
	);
	fetchSpy.mockResolvedValue(
		Response.json({ icons: ["lucide:../evil"], total: 1 }),
	);
	await expect(iconsProvider.search({ query: "laptop" })).rejects.toThrow(
		"Unsupported icon ID",
	);
	fetchSpy.mockRestore();
});
test("preserves source details and validates fixed-host SVG URLs", () => {
	expect(getIconDetails("icons:lucide:laptop")).toMatchObject({
		license: "ISC",
		url: "https://icon-sets.iconify.design/lucide/laptop/",
	});
	expect(getIconDetails("logos:simple-icons:github").license).toBe(
		"Per-brand terms",
	);
	const url = new URL(iconSvgUrl("icons:mdi:home", "#ff0000"));
	expect(url.origin).toBe("https://api.iconify.design");
	expect(url.pathname).toBe("/mdi/home.svg");
	expect(url.searchParams.get("color")).toBe("#ff0000");
	expect(url.searchParams.get("height")).toBe("1024");
	for (const value of [
		"logos:lucide:laptop",
		"icons:simple-icons:github",
		"icons:lucide:../x",
		"icons:https://evil.test/a",
	])
		expect(() => iconSvgUrl(value)).toThrow();
	expect(() => iconSvgUrl("icons:lucide:laptop", "url(evil)")).toThrow();
});

test("logo catalogue includes non-starter brands, deduplicates categories and caches successful loads", async () => {
	const provider = createIconifyProvider(
		"logos",
		["simple-icons"],
		["simple-icons:github"],
	);
	const fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		Response.json({
			prefix: "simple-icons",
			uncategorized: ["github", "spotify"],
			categories: { Tools: ["spotify", "vercel"] },
			hidden: ["old-logo"],
		}),
	);
	const result = await provider.browse({});
	expect(result.sections[0].items.map((item) => item.id)).toEqual([
		"logos:simple-icons:github",
		"logos:simple-icons:spotify",
		"logos:simple-icons:vercel",
	]);
	await provider.browse({});
	expect(fetchSpy).toHaveBeenCalledTimes(1);
	fetchSpy.mockRestore();
});
test("a failed logo catalogue can be retried", async () => {
	const provider = createIconifyProvider("logos", ["simple-icons"], []);
	const fetchSpy = spyOn(globalThis, "fetch")
		.mockResolvedValueOnce(new Response("", { status: 503 }))
		.mockResolvedValueOnce(
			Response.json({ prefix: "simple-icons", uncategorized: ["spotify"] }),
		);
	await expect(provider.browse({})).rejects.toThrow("HTTP 503");
	expect((await provider.browse({})).sections[0].items[0].id).toBe(
		"logos:simple-icons:spotify",
	);
	fetchSpy.mockRestore();
});

test("icons browse is grouped into useful collections", async () => {
	const result = await iconsProvider.browse({});
	expect(result.sections.map((section) => section.title)).toEqual([
		"Technology",
		"Communication",
		"Creative",
		"Everyday",
	]);
	expect(result.sections.flatMap((section) => section.items)).toHaveLength(32);
});
