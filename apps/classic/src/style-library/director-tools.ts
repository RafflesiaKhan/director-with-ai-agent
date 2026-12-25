import { z } from "zod";
import {
	catalogueSchema,
	searchStyles,
	styleCredit,
	styleFormats,
	styleWorksAs,
	visibleEntries,
} from "./catalogue";

/** Director tools (they run on the server or in the browser, so no file access) over the bundled style library (plan 33 · S4). */
export const styleToolSchemas = {
	find_styles: z
		.object({
			query: z.string().trim().max(300),
			format: z.enum(styleFormats).optional(),
			worksAs: z.enum(styleWorksAs).optional(),
		})
		.strict(),
	read_style: z
		.object({
			source: z.string().min(1).max(60),
			slug: z.string().regex(/^[a-z0-9-]{1,100}$/),
		})
		.strict(),
};

// Loaded on first use so the catalogue stays out of the editor bundle.
const entries = async () =>
	visibleEntries(
		catalogueSchema.parse((await import("./catalogue.json")).default),
	);

export async function styleToolResult(
	name: keyof typeof styleToolSchemas,
	args: unknown,
) {
	if (name === "find_styles") {
		const input = styleToolSchemas.find_styles.parse(args);
		const all = await entries();
		const found = input.query ? searchStyles(all, { ...input, limit: 8 }) : [];
		if (found.length)
			return {
				styles: found.map((entry) => ({
					source: entry.source,
					slug: entry.slug,
					name: entry.name,
					...(entry.nameZh && { nameZh: entry.nameZh }),
					category: entry.category,
					line: entry.line,
					uses: entry.uses,
					formats: entry.formats,
					worksAs: entry.worksAs,
					card: `/style-library/${entry.source}/${entry.slug}`,
				})),
			};
		// Topics rarely share words with style texts: give the whole (filtered) list to choose from.
		const listed = searchStyles(all, {
			...input,
			query: "",
			limit: all.length,
		});
		return {
			note: input.query
				? "No style matched those words by name or text. Here is every style for this filter, briefly; choose by fit to the topic, then read_style for details."
				: "Every style for this filter, briefly; choose by fit, then read_style for details.",
			styles: listed.map((entry) => ({
				source: entry.source,
				slug: entry.slug,
				name: entry.name,
				category: entry.category,
				line: entry.line,
				worksAs: entry.worksAs,
			})),
		};
	}
	const { source, slug } = styleToolSchemas.read_style.parse(args);
	const entry = (await entries()).find(
		(item) => item.source === source && item.slug === slug,
	);
	if (!entry) return { error: "No such style. Use find_styles first." };
	return {
		style: {
			...entry,
			card: `/style-library/${entry.source}/${entry.slug}`,
			credit: styleCredit(entry),
		},
	};
}
