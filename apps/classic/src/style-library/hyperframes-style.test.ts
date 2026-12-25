import { describe, expect, test } from "bun:test";
import {
	hyperframesStyleBrief,
	hyperframesStyleSchema,
	readHyperframesStyle,
} from "./hyperframes-style";

describe("a library style in a HyperFrames run", () => {
	test("STYLE.md gets the full text under its credit", async () => {
		const style = await readHyperframesStyle({ source: "huashu", slug: "ink" });
		expect(style?.text).toStartWith(
			"<!-- Chinese Xieyi Ink Painting (Bada Shanren / Qi Baishi) from huashu-art-motion",
		);
		expect(style?.text).toContain("translated from Chinese");
		expect(style?.text.match(/<!--/g)).toHaveLength(1);
		expect(style?.text).toContain("# Chinese Xieyi Ink Painting");
	});

	test("the brief points at STYLE.md and carries the short version", async () => {
		const style = await readHyperframesStyle({
			source: "opuscar",
			slug: "woodcut",
		});
		if (!style) throw new Error("woodcut missing");
		const brief = hyperframesStyleBrief(style.entry);
		expect(brief).toContain(`library style "${style.entry.name}"`);
		expect(brief).toContain("STYLE.md");
		expect(brief).toContain(style.entry.visualPromptFragments[0]);
		expect(brief).toContain(style.entry.negativeConstraints[0]);
	});

	test("unknown or malformed styles are refused", async () => {
		expect(
			await readHyperframesStyle({ source: "opuscar", slug: "nope" }),
		).toBeNull();
		expect(
			hyperframesStyleSchema.safeParse({ source: "opuscar", slug: "../x" })
				.success,
		).toBe(false);
	});
});
