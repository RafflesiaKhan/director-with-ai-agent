import { z } from "zod";
import { styleSchema } from "@/brand-guidelines/schema";

/**
 * Style Library catalogue (plan 33 · S1). Written by scripts/import-style-library.ts from
 * pinned upstream sources; nothing here calls a model at runtime.
 */

/** The YouTube formats a style suits; our own tags, assigned at import. */
export const styleFormats = [
	"faceless-explainer",
	"history-documentary",
	"finance-data",
	"story-book",
	"kids",
	"tutorial",
	"shorts",
	"mystery-true-crime",
	"tech-product",
	"music-ambience",
] as const;

/** "images": the look fits an image prompt today. "code-drawn": it needs animation code. */
export const styleWorksAs = ["images", "code-drawn"] as const;

export const styleSources = {
	opuscar: {
		name: "Lemo-Opuscar",
		credit: "Lemo-Opuscar by Lemomo (LemoLab)",
		url: "https://github.com/lemomo-ai/lemo-opuscar",
		licence: "CC BY-NC 4.0",
		licenceUrl: "https://creativecommons.org/licenses/by-nc/4.0/",
		/** Non-commercial texts: kept out of the hosted trial (plan 31). */
		hosted: false,
		posters: true,
	},
	anidoodle: {
		name: "Anidoodle",
		credit: "Anidoodle by Alex Greenshpun",
		url: "https://github.com/alexgreensh/anidoodle",
		licence: "Apache-2.0",
		licenceUrl: "https://www.apache.org/licenses/LICENSE-2.0",
		hosted: true,
		posters: false,
	},
	huashu: {
		name: "Huashu Art Motion",
		credit: "huashu-art-motion by alchaincyf (花叔)",
		url: "https://github.com/alchaincyf/huashu-art-motion",
		licence: "MIT",
		licenceUrl: "https://opensource.org/license/mit",
		hosted: true,
		posters: false,
	},
} as const;
export type StyleSource = keyof typeof styleSources;

const phrase = z.string().trim().min(1).max(160);

export const catalogueEntrySchema = z
	.object({
		source: z.enum(Object.keys(styleSources) as [StyleSource]),
		slug: z.string().regex(/^[a-z0-9-]+$/),
		/** Upstream commit the text was taken from. */
		version: z.string().regex(/^[0-9a-f]{40}$/),
		/** SHA-256 of the upstream text, so a re-import only re-summarises changed styles. */
		textHash: z.string().regex(/^[0-9a-f]{64}$/),
		name: z.string().trim().min(1).max(120),
		nameZh: z.string().trim().max(60).optional(),
		category: z.string().trim().min(1).max(60),
		line: z.string().trim().min(1).max(400),
		uses: z.array(z.string().trim().min(1).max(60)).max(8),
		/** Upstream file of the style text, when the source keeps one file per style. */
		path: z.string().trim().min(1).max(200).optional(),
		/** Extra author credit for contributed styles. */
		author: z.string().trim().max(60).optional(),
		formats: z.array(z.enum(styleFormats)).min(1).max(4),
		worksAs: z.enum(styleWorksAs),
		/** Short guideline version of the style, written once by a model and reviewed. */
		storyRules: z.string().trim().min(1).max(1200),
		visualPromptFragments: z.array(phrase).min(3).max(12),
		negativeConstraints: z.array(phrase).min(2).max(10),
	})
	.strict();
export type CatalogueEntry = z.infer<typeof catalogueEntrySchema>;

export const catalogueSchema = z
	.array(catalogueEntrySchema)
	.refine(
		(entries) =>
			new Set(entries.map(({ source, slug }) => `${source}/${slug}`)).size ===
			entries.length,
		"Each style appears once",
	);

/** The credit line every copy of a library style carries. */
export function styleCredit(entry: CatalogueEntry) {
	const source = styleSources[entry.source];
	const by = entry.author
		? `${entry.name} by ${entry.author}, in ${source.credit}`
		: `${entry.name} from ${source.credit}`;
	const link = entry.path
		? `${source.url}/blob/${entry.version}/${entry.path}`
		: `${source.url}/tree/${entry.version}/styles/${entry.slug}`;
	return `${by} (${link}), ${source.licence} (${source.licenceUrl}). Adapted: ${entry.source === "huashu" ? "translated from Chinese and " : ""}summarised for OpenCut guidelines.`;
}

/** A library style as a new, editable guideline style (plan 33 · mapping). */
export function toGuidelineStyle(entry: CatalogueEntry, id: string) {
	return styleSchema.parse({
		id,
		name: entry.name,
		storyRules: entry.storyRules,
		visualPromptFragments: entry.visualPromptFragments,
		negativeConstraints: entry.negativeConstraints,
		notes: styleCredit(entry),
		libraryRef: {
			source: entry.source,
			slug: entry.slug,
			version: entry.version,
			licence: styleSources[entry.source].licence,
		},
	});
}

/**
 * The guideline with this library style added as a new editable style.
 * Throws when the guideline already holds it or is full (20 styles).
 */
export function addLibraryStyle<
	G extends {
		styles: { id: string; libraryRef?: { source: string; slug: string } }[];
	},
>(guideline: G, entry: CatalogueEntry): G {
	const already = guideline.styles.find(
		({ libraryRef }) =>
			libraryRef?.source === entry.source && libraryRef.slug === entry.slug,
	);
	if (already)
		throw new Error(
			`This guideline already has ${entry.name} (style "${already.id}").`,
		);
	if (guideline.styles.length >= 20)
		throw new Error(
			"This guideline already has 20 styles, the most it can hold.",
		);
	const ids = new Set(guideline.styles.map(({ id }) => id));
	let id = entry.slug;
	for (let n = 2; ids.has(id); n++) id = `${entry.slug}-${n}`;
	return {
		...guideline,
		styles: [...guideline.styles, toGuidelineStyle(entry, id)],
	};
}

/** Entries this build may show: non-commercial sources only in the local app (plan 31). */
export function visibleEntries(
	entries: CatalogueEntry[],
	local = process.env.NEXT_PUBLIC_OPENCUT_LOCAL === "1",
) {
	return entries.filter(({ source }) => local || styleSources[source].hosted);
}

export const formatLabels: Record<(typeof styleFormats)[number], string> = {
	"faceless-explainer": "Faceless explainer",
	"history-documentary": "History & documentary",
	"finance-data": "Finance & data",
	"story-book": "Story & book reading",
	kids: "Kids",
	tutorial: "Tutorial",
	shorts: "Shorts",
	"mystery-true-crime": "Mystery & true crime",
	"tech-product": "Tech & product",
	"music-ambience": "Music & ambience",
};

/** The library style as this video's style (plan 33 · Start a video in a style). */
export function toVideoStyle(entry: CatalogueEntry) {
	return {
		source: entry.source,
		slug: entry.slug,
		version: entry.version,
		name: entry.name,
		visualPromptFragments: entry.visualPromptFragments,
		negativeConstraints: entry.negativeConstraints,
	};
}

/** Finds styles by topic words or name (English or Chinese), best matches first. */
export function searchStyles(
	entries: CatalogueEntry[],
	{
		query = "",
		format,
		worksAs,
		limit = 8,
	}: {
		query?: string;
		format?: (typeof styleFormats)[number];
		worksAs?: (typeof styleWorksAs)[number];
		limit?: number;
	},
) {
	const words = query
		.toLowerCase()
		.split(/[^\p{L}\p{N}]+/u)
		.filter((word) => word.length > 2 || /\p{Script=Han}/u.test(word));
	const whole = query.trim().toLowerCase();
	return entries
		.filter(
			(entry) =>
				(!format || entry.formats.includes(format)) &&
				(!worksAs || entry.worksAs === worksAs),
		)
		.map((entry) => {
			const name =
				`${entry.name} ${entry.nameZh ?? ""} ${entry.slug}`.toLowerCase();
			const body = [
				entry.line,
				entry.category,
				...entry.uses,
				...entry.formats.map((id) => formatLabels[id]),
				entry.storyRules,
				...entry.visualPromptFragments,
			]
				.join(" ")
				.toLowerCase();
			const score =
				(whole && name.includes(whole) ? 20 : 0) +
				words.reduce(
					(total, word) =>
						total +
						(name.includes(word) ? 3 : 0) +
						(body.includes(word) ? 1 : 0),
					0,
				);
			return { entry, score };
		})
		.filter(({ score }) => score > 0 || !words.length)
		.sort(
			(a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name),
		)
		.slice(0, limit)
		.map(({ entry }) => entry);
}
