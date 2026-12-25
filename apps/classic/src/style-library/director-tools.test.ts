import { describe, expect, test } from "bun:test";
import { illustrationGuidance } from "@/director/illustration-plan";
import catalogue from "./catalogue.json";
import { catalogueSchema, searchStyles, toVideoStyle } from "./catalogue";
import { styleToolResult } from "./director-tools";

const entries = catalogueSchema.parse(catalogue);
process.env.NEXT_PUBLIC_OPENCUT_LOCAL = "1";

describe("style search", () => {
	test("finds a style by English or Chinese name first", () => {
		expect(searchStyles(entries, { query: "woodcut" })[0]?.slug).toBe(
			"woodcut",
		);
		expect(searchStyles(entries, { query: "木刻版画" })[0]?.slug).toBe(
			"woodcut",
		);
	});

	test("filters by format and production fit", () => {
		const found = searchStyles(entries, {
			query: "history war empire",
			format: "history-documentary",
			worksAs: "images",
		});
		expect(found.length).toBeGreaterThan(0);
		for (const entry of found) {
			expect(entry.formats).toContain("history-documentary");
			expect(entry.worksAs).toBe("images");
		}
	});
});

describe("Director style tools", () => {
	test("find_styles returns short cards with links", async () => {
		const result = (await styleToolResult("find_styles", {
			query: "chalkboard",
		})) as { styles: Record<string, unknown>[] };
		// Opuscar and Anidoodle both have a Chalkboard style.
		expect(result.styles.slice(0, 2).map(({ card }) => card)).toEqual(
			expect.arrayContaining([
				"/style-library/opuscar/chalkboard",
				"/style-library/anidoodle/chalkboard",
			]),
		);
		expect(result.styles[0]).not.toHaveProperty("storyRules");
	});

	test("read_style gives the guideline version and credit", async () => {
		const result = (await styleToolResult("read_style", {
			source: "opuscar",
			slug: "woodcut",
		})) as { style: { credit: string; storyRules: string } };
		expect(result.style.credit).toContain("Lemo-Opuscar");
		expect(result.style.storyRules.length).toBeGreaterThan(100);
		expect(
			await styleToolResult("read_style", { source: "opuscar", slug: "nope" }),
		).toHaveProperty("error");
	});
});

describe("a video style in image prompts", () => {
	const woodcut = entries.find(({ slug }) => slug === "woodcut");
	if (!woodcut) throw new Error("woodcut missing");
	const base = { drafts: [], activeVersion: 1, jobs: [] };

	test("leads the guidance and keeps the channel's", () => {
		const guidance = illustrationGuidance({
			...base,
			videoStyle: toVideoStyle(woodcut),
			series: {
				id: "c",
				revision: 1,
				references: [],
				usedFables: [],
				guidelineSnapshot: {
					id: "c",
					revision: 1,
					channelName: "C",
					brief: "",
					imageGuidance: "Popy the panda, round ears",
				},
			},
		});
		expect(guidance?.startsWith("Style for this video (Woodcut Print)")).toBe(
			true,
		);
		expect(guidance).toContain("Popy the panda, round ears");
	});

	test("without a video style the channel guidance is unchanged", () => {
		expect(illustrationGuidance(base)).toBeUndefined();
		expect(
			illustrationGuidance({ ...base, videoStyle: toVideoStyle(woodcut) }),
		).not.toContain("Channel guidance");
	});
});

test("find_styles lists every style for a filter when words match nothing", async () => {
	const result = (await styleToolResult("find_styles", {
		query: "money",
		format: "finance-data",
	})) as { note: string; styles: { slug: string }[] };
	expect(result.note).toContain("No style matched");
	expect(result.styles.length).toBe(
		entries.filter(({ formats }) => formats.includes("finance-data")).length,
	);
});
