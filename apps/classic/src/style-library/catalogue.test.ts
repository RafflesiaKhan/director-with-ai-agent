import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import catalogue from "./catalogue.json";
import { guidelineSchema } from "@/brand-guidelines/schema";
import { humanPerspectiveGuideline } from "@/brand-guidelines/seeds";
import {
	addLibraryStyle,
	type CatalogueEntry,
	catalogueSchema,
	styleCredit,
	styleSources,
	toGuidelineStyle,
} from "./catalogue";

const dir = join(import.meta.dir);
const entries = catalogueSchema.parse(catalogue);

describe("style library catalogue", () => {
	test("holds 99 Opuscar, 30 Anidoodle and 31 Huashu styles, each with its full text", () => {
		const count = (name: string) =>
			entries.filter(({ source }) => source === name).length;
		expect([count("opuscar"), count("anidoodle"), count("huashu")]).toEqual([
			99, 30, 31,
		]);
		for (const { source, slug } of entries)
			expect(existsSync(join(dir, "styles", source, `${slug}.md`))).toBe(true);
	});

	test("ships a NOTICE crediting every source", () => {
		const notice = readFileSync(join(dir, "NOTICE.md"), "utf8");
		expect(notice).toContain("Lemo-Opuscar by Lemomo (LemoLab)");
		expect(notice).toContain("CC BY-NC 4.0");
		expect(notice).toContain("EianLu");
		expect(notice).toContain("2nd1st");
		expect(notice).toContain("Anidoodle by Alex Greenshpun");
		expect(notice).toContain("Apache License, Version 2.0");
		expect(notice).toContain("huashu-art-motion by alchaincyf");
		expect(notice).toContain("MIT");
	});

	test("every style maps onto a valid guideline style with its credit", () => {
		for (const entry of entries) {
			const style = toGuidelineStyle(entry, `lib-${entry.slug}`);
			expect(style.name).toBe(entry.name);
			expect(style.notes).toContain(styleSources[entry.source].credit);
		}
	});

	test("both production fits are used", () => {
		expect(new Set(entries.map(({ worksAs }) => worksAs)).size).toBe(2);
	});

	test("contributed styles credit their author too", () => {
		const entry = {
			source: "opuscar",
			slug: "memphis-diorama",
			version: "2ef41cca9a9330c96c00ec0d8d40807b4b062bb4",
			name: "Memphis Diorama",
			author: "EianLu",
		} as CatalogueEntry;
		expect(styleCredit(entry)).toStartWith(
			"Memphis Diorama by EianLu, in Lemo-Opuscar by Lemomo (LemoLab)",
		);
	});

	test("single-file sources link to the file, and translations say so", () => {
		const ink = entries.find(
			({ source, slug }) => source === "huashu" && slug === "ink",
		);
		expect(ink && styleCredit(ink)).toContain(
			"huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/",
		);
		expect(ink && styleCredit(ink)).toContain("translated from Chinese");
		const blueprint = entries.find(
			({ slug }) => slug === "cyanotype-blueprint",
		);
		expect(blueprint && styleCredit(blueprint)).toContain(
			"anidoodle/blob/4c782c89199ed27ab6394b9b1a744eb61e9fc159/skills/anidoodle/references/styles/blueprint.md), Apache-2.0",
		);
	});
});

describe("adding a library style to a guideline", () => {
	const entries = catalogueSchema.parse(catalogue);
	const woodcut = entries.find(({ slug }) => slug === "woodcut");
	if (!woodcut) throw new Error("woodcut missing");

	test("copies the style in with its source and credit", () => {
		const next = addLibraryStyle(humanPerspectiveGuideline, woodcut);
		expect(guidelineSchema.parse(next).styles).toHaveLength(
			humanPerspectiveGuideline.styles.length + 1,
		);
		const added = next.styles.at(-1);
		expect(added?.id).toBe("woodcut");
		expect(added?.libraryRef).toEqual({
			source: "opuscar",
			slug: "woodcut",
			version: woodcut.version,
			licence: "CC BY-NC 4.0",
		});
		expect(added?.notes).toContain("Lemo-Opuscar");
		expect(humanPerspectiveGuideline.styles.at(-1)?.id).not.toBe("woodcut");
	});

	test("refuses the same style twice and keeps ids unique", () => {
		const once = addLibraryStyle(humanPerspectiveGuideline, woodcut);
		expect(() => addLibraryStyle(once, woodcut)).toThrow("already has");
		const clash = {
			...humanPerspectiveGuideline,
			styles: [{ ...humanPerspectiveGuideline.styles[0], id: "woodcut" }],
		};
		expect(addLibraryStyle(clash, woodcut).styles.at(-1)?.id).toBe("woodcut-2");
	});

	test("refuses a full guideline", () => {
		const full = {
			...humanPerspectiveGuideline,
			styles: Array.from({ length: 20 }, (_, n) => ({
				...humanPerspectiveGuideline.styles[0],
				id: `s${n}`,
			})),
		};
		expect(() => addLibraryStyle(full, woodcut)).toThrow("20 styles");
	});
});
