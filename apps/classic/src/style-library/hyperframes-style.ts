import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import catalogue from "./catalogue.json";
import { type CatalogueEntry, catalogueSchema, styleCredit } from "./catalogue";

/** A library style chosen in the HyperFrames tab (server only: reads the style text). */
export const hyperframesStyleSchema = z
	.object({
		source: z.string().min(1).max(60),
		slug: z.string().regex(/^[a-z0-9-]{1,100}$/),
	})
	.strict();

/** The system-prompt paragraph that makes a run follow the style written to STYLE.md. */
export function hyperframesStyleBrief(entry: CatalogueEntry) {
	return [
		`This video is in the library style "${entry.name}". STYLE.md in the project holds its full description: read it right after index.html and follow its look (materials, colour, type, motion, camera and pacing) in every scene. Draw it with HTML, CSS, inline SVG and GSAP. Where it describes another tool's renderer or code (file names, functions, frame-by-frame canvas work), take the look and leave the code.`,
		`In short: ${entry.storyRules}`,
		`Look: ${entry.visualPromptFragments.join("; ")}.`,
		`Avoid: ${entry.negativeConstraints.join("; ")}.`,
		"Leave STYLE.md as it is: it carries the style's credit.",
	].join("\n");
}

/** The entry and the text to write to STYLE.md, with its credit line on top. */
export async function readHyperframesStyle(
	ref: z.infer<typeof hyperframesStyleSchema>,
) {
	const entry = catalogueSchema
		.parse(catalogue)
		.find(({ source, slug }) => source === ref.source && slug === ref.slug);
	if (!entry) return null;
	const text = await readFile(
		join(
			process.cwd(),
			"src",
			"style-library",
			"styles",
			entry.source,
			`${entry.slug}.md`,
		),
		"utf8",
	);
	return {
		entry,
		text: `<!-- ${styleCredit(entry)} -->\n\n${text.replace(/^<!--[\s\S]*?-->\s*/, "")}`,
	};
}
