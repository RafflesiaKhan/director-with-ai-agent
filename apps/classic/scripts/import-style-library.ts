/**
 * Imports the Style Library catalogue (plan 33 · S1, S5) from pinned commits of Lemo-Opuscar,
 * Anidoodle and huashu-art-motion.
 *
 *   OPENCUT_LOCAL=1 OPENCUT_WORKSPACE_DIR=<workspace> bun scripts/import-style-library.ts \
 *     [--model <id>] [--sources opuscar,anidoodle,huashu]
 *
 * A model id starting with "gpt" uses OpenAI (OPENAI_API_KEY), any other Anthropic.
 * Copies each style text (huashu's are translated from Chinese once), and asks a model once
 * per style for the short guideline version
 * (story rules, prompt fragments, constraints, formats, production fit). A style whose text
 * is unchanged keeps its earlier summary, so a re-run only pays for what changed. Each model
 * call is recorded in the usage ledger under the job "style-library".
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { z } from "zod";
import {
	type CatalogueEntry,
	catalogueEntrySchema,
	catalogueSchema,
	type StyleSource,
	styleFormats,
	styleSources,
	styleWorksAs,
} from "@/style-library/catalogue";
import { recordUsage } from "@/usage/ledger";
import { replyTokens } from "@/usage/usage";

const OPUSCAR_COMMIT = "2ef41cca9a9330c96c00ec0d8d40807b4b062bb4"; // v2.0.0
const ANIDOODLE_COMMIT = "4c782c89199ed27ab6394b9b1a744eb61e9fc159";
const ANIDOODLE_DIR = "skills/anidoodle/references/styles";
const HUASHU_COMMIT = "ca7faa69ef7fd4e811a097ed4363d04810767157";
const HUASHU_DIR = "references/风格配方";
/**
 * Huashu cards left out: ones that imitate a living franchise, studio or artist (on YouTube
 * they invite copyright claims), and cards 38+, which its own index rates as unfinished research.
 */
const HUASHU_SKIP = [
	"21_kusama",
	"25_ghibli",
	"27_kirby",
	"35_shinkai",
	"37_rick_morty",
];
const OUT = join(import.meta.dir, "..", "src", "style-library");
const model = process.argv.includes("--model")
	? process.argv[process.argv.indexOf("--model") + 1]
	: "claude-opus-5-5";
const CONCURRENCY = 4;

const openai = model.startsWith("gpt");
const summarySchema = catalogueEntrySchema.pick({
	line: true,
	formats: true,
	worksAs: true,
	storyRules: true,
	visualPromptFragments: true,
	negativeConstraints: true,
});

const SYSTEM = `You turn a detailed video style description into a short, reusable style for a YouTube creator's brand guideline. The guideline is used to write image prompts for scenes (still images, made with an image generator) and to brief an AI director.

Reply with one JSON object and nothing else:
{
  "line": string, one sentence under 200 characters saying what the style looks like, for a style card,
  "storyRules": string, at most 900 characters: what the style is and is not, how scenes are staged and how the camera behaves, in plain words a director can follow,
  "visualPromptFragments": 6 to 10 short phrases (each under 120 characters) that can be pasted into an image prompt: materials, rendering, lighting, colour palette with named colours, texture, composition, type. No code, engine or software terms (no Canvas2D, shaders, alpha, HDRI, tone mapping, frame rates),
  "negativeConstraints": 4 to 8 short phrases saying what to avoid (each under 120 characters),
  "formats": 1 to 4 of ${JSON.stringify(styleFormats)}: the YouTube formats this look suits best,
  "worksAs": one of ${JSON.stringify(styleWorksAs)}: "images" if a single still image from an image generator can carry the look, "code-drawn" if the look depends on motion, live data, generated graphics or timing
}

Never name a film, franchise, studio, brand, game or living artist, even if the source does: describe the look instead.`;

/** One model call; returns the reply text. Retries network errors, 429 and 5xx. */
async function ask(
	key: string,
	name: string,
	system: string,
	text: string,
	maxTokens: number,
) {
	for (let attempt = 1; ; attempt++) {
		console.log(`  calling ${name} (attempt ${attempt})`);
		const response = await fetch(
			openai
				? "https://api.openai.com/v1/responses"
				: "https://api.anthropic.com/v1/messages",
			{
				method: "POST",
				signal: AbortSignal.timeout(300_000),
				headers: openai
					? {
							"content-type": "application/json",
							authorization: `Bearer ${key}`,
						}
					: {
							"content-type": "application/json",
							"x-api-key": key,
							"anthropic-version": "2023-06-01",
						},
				body: JSON.stringify(
					openai
						? {
								model,
								store: false,
								instructions: system,
								input: text,
								max_output_tokens: maxTokens,
								reasoning: { effort: "low" },
							}
						: {
								model,
								max_tokens: maxTokens,
								system,
								messages: [{ role: "user", content: text }],
							},
				),
			},
		).catch((error: Error) => {
			if (attempt < 3) return null;
			throw new Error(`${name}: ${error.message}`);
		});
		if (!response) continue;
		if (!response.ok) {
			if (attempt < 3 && (response.status === 429 || response.status >= 500)) {
				await Bun.sleep(5000 * attempt);
				continue;
			}
			throw new Error(
				`${name}: HTTP ${response.status} ${await response.text()}`,
			);
		}
		const reply = await response.json();
		const tokens = replyTokens(reply);
		if (tokens)
			await recordUsage({
				provider: openai ? "openai" : "anthropic",
				model,
				job: "style-library",
				units: tokens,
			});
		const raw = openai
			? (
					reply.output as {
						type: string;
						content?: { type: string; text: string }[];
					}[]
				)
					?.flatMap((item) =>
						item.type === "message" ? (item.content ?? []) : [],
					)
					.filter((part) => part.type === "output_text")
					.map((part) => part.text)
					.join("")
			: (reply.content?.find((item: { type: string }) => item.type === "text")
					?.text as string | undefined);
		if (raw) return raw;
		if (attempt >= 3) throw new Error(`${name}: empty reply.`);
	}
}

async function summarise(key: string, name: string, text: string) {
	for (let attempt = 1; ; attempt++) {
		const raw = await ask(key, name, SYSTEM, `Style: ${name}\n\n${text}`, 4000);
		let json: unknown = null;
		try {
			json = JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1));
		} catch {}
		const parsed = summarySchema.safeParse(json);
		if (parsed.success) return parsed.data;
		if (attempt >= 3) throw new Error(`${name}: no valid summary.`);
	}
}

const TRANSLATE = `Translate this Chinese style card for a code-drawn animation style into clear English Markdown. Keep the structure, headings, lists, numbers, colours, code names and formulas exactly. The first line must be "# " followed by a short English name for the style (art movement or medium, with the artist's name if the card has one), nothing else on that line. Reply with the translation only.`;

type Item = {
	source: StyleSource;
	slug: string;
	version: string;
	path?: string;
	name: string;
	nameZh?: string;
	category: string;
	line?: string;
	uses: string[];
	author?: string;
	text: string;
	poster?: string;
	translate?: boolean;
};

/** A partial checkout of `paths` at `commit`, or the given directory, which must be at it. */
function checkout(
	source: StyleSource,
	commit: string,
	paths: string[],
	dir?: string,
) {
	if (dir) {
		const head = execFileSync("git", ["-C", dir, "rev-parse", "HEAD"], {
			encoding: "utf8",
		}).trim();
		if (head !== commit)
			throw new Error(`${dir} is at ${head}, not ${commit}.`);
		return dir;
	}
	const repo = mkdtempSync(join(tmpdir(), `${source}-`));
	execFileSync("git", [
		"clone",
		"--quiet",
		"--filter=blob:none",
		"--no-checkout",
		styleSources[source].url,
		repo,
	]);
	execFileSync("git", [
		"-C",
		repo,
		"checkout",
		"--quiet",
		commit,
		"--",
		...paths,
	]);
	return repo;
}

const arg = (name: string) =>
	process.argv.includes(name)
		? process.argv[process.argv.indexOf(name) + 1]
		: undefined;

function opuscarItems(): Item[] {
	// Only the text files and posters: the repository's films are ~200 MB.
	const repo = checkout(
		"opuscar",
		OPUSCAR_COMMIT,
		[
			":(glob)styles/*/style.json",
			":(glob)styles/*/STYLE.md",
			":(glob)styles/*/poster.jpg",
		],
		arg("--source"),
	);
	return readdirSync(join(repo, "styles"))
		.filter(
			(slug) =>
				existsSync(join(repo, "styles", slug, "style.json")) &&
				!slug.startsWith("_"),
		)
		.map((slug) => {
			const dir = join(repo, "styles", slug);
			const meta = JSON.parse(readFileSync(join(dir, "style.json"), "utf8"));
			const text = readFileSync(join(dir, "STYLE.md"), "utf8");
			const author = /EianLu/.test(text + JSON.stringify(meta))
				? "EianLu"
				: /2nd1st/.test(text + JSON.stringify(meta))
					? "2nd1st"
					: undefined;
			return {
				source: "opuscar",
				slug,
				version: OPUSCAR_COMMIT,
				name: meta.en,
				nameZh: meta.cn || undefined,
				category: meta.category_en,
				line: meta.line,
				uses: meta.uses ?? [],
				author,
				text,
				poster: existsSync(join(dir, "poster.jpg"))
					? join(dir, "poster.jpg")
					: undefined,
			};
		});
}

const slugify = (text: string) =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-|-$/g, "");

function anidoodleItems(): Item[] {
	const repo = checkout("anidoodle", ANIDOODLE_COMMIT, [
		ANIDOODLE_DIR,
		"NOTICE",
	]);
	// INDEX.md rows: | 10 | Cut-paper collage (`fox`) | medium | `…/fox.ts` | `…/foxDraw.ts` |
	const rows = readFileSync(join(repo, ANIDOODLE_DIR, "INDEX.md"), "utf8")
		.split("\n")
		.map((row) => row.split("|").map((cell) => cell.trim()))
		.filter((cells) => /^\d+$/.test(cells[1] ?? ""));
	return readdirSync(join(repo, ANIDOODLE_DIR))
		.filter((file) => file.endsWith(".md") && file !== "INDEX.md")
		.map((file) => {
			const id = file.replace(/\.md$/, "");
			const row = rows.find(
				(cells) =>
					cells[2].includes(`(\`${id}\`)`) || cells[5].includes(`/${id}.ts`),
			);
			if (!row) throw new Error(`anidoodle: ${file} is not in INDEX.md.`);
			const name = row[2].replace(/\s*\(`.*$/, "");
			return {
				source: "anidoodle",
				slug: slugify(name),
				version: ANIDOODLE_COMMIT,
				path: `${ANIDOODLE_DIR}/${file}`,
				name,
				category: "Hand-drawn media",
				line: `${row[3][0].toUpperCase()}${row[3].slice(1)}.`.slice(0, 400),
				uses: [],
				text: readFileSync(join(repo, ANIDOODLE_DIR, file), "utf8"),
			};
		});
}

function huashuItems(): Item[] {
	const repo = checkout("huashu", HUASHU_COMMIT, [HUASHU_DIR]);
	const index = readFileSync(join(repo, HUASHU_DIR, "INDEX.md"), "utf8");
	const eras = index.slice(index.indexOf("## 时代标本"));
	return readdirSync(join(repo, HUASHU_DIR))
		.filter((file) => /^\d\d_[a-z0-9_]+\.md$/.test(file))
		.map((file) => file.replace(/\.md$/, ""))
		.filter((id) => Number(id.slice(0, 2)) < 38 && !HUASHU_SKIP.includes(id))
		.map((id) => {
			const text = readFileSync(join(repo, HUASHU_DIR, `${id}.md`), "utf8");
			// "# 17_ink · 中国水墨写意（八大山人／齐白石）"
			const nameZh = text
				.split("\n")[0]
				.replace(/^#\s*[^·]*·\s*/, "")
				.trim()
				.slice(0, 60);
			return {
				source: "huashu",
				slug: id.slice(3).replace(/_/g, "-"),
				version: HUASHU_COMMIT,
				path: `${HUASHU_DIR}/${id}.md`,
				name: nameZh,
				nameZh,
				category: eras.includes(`| ${id} |`)
					? "Art history eras"
					: "Art movements",
				uses: [],
				text,
				translate: true,
			};
		});
}

async function main() {
	const keyName = openai ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY";
	const key = process.env[keyName];
	if (!key) throw new Error(`${keyName} is not set (.env.local).`);

	const sources = (arg("--sources") ?? "opuscar,anidoodle,huashu").split(",");
	const only = arg("--only");
	const items = [
		...(sources.includes("opuscar") ? opuscarItems() : []),
		...(sources.includes("anidoodle") ? anidoodleItems() : []),
		...(sources.includes("huashu") ? huashuItems() : []),
	].filter((item) => !only || item.slug === only);

	const cataloguePath = join(OUT, "catalogue.json");
	const earlier = new Map<string, CatalogueEntry>(
		existsSync(cataloguePath)
			? catalogueSchema
					.parse(JSON.parse(readFileSync(cataloguePath, "utf8")))
					.map((entry) => [`${entry.source}/${entry.slug}`, entry])
			: [],
	);
	const POSTERS = join(import.meta.dir, "..", "public", "style-library");
	for (const source of sources) {
		await mkdir(join(OUT, "styles", source), { recursive: true });
		if (styleSources[source as StyleSource]?.posters)
			await mkdir(join(POSTERS, source), { recursive: true });
	}

	const entries: CatalogueEntry[] = [];
	const failed: string[] = [];
	let next = 0;
	let called = 0;
	// Saved after every style, so a failure never loses finished summaries.
	let saving = Promise.resolve();
	const save = () => {
		const done = new Set(
			entries.map(({ source, slug }) => `${source}/${slug}`),
		);
		const all = [
			...[...earlier.entries()]
				.filter(([id]) => !done.has(id))
				.map(([, entry]) => entry),
			...entries,
		].sort(
			(a, b) =>
				a.category.localeCompare(b.category) || a.name.localeCompare(b.name),
		);
		saving = saving.then(() =>
			writeFile(
				cataloguePath,
				`${JSON.stringify(catalogueSchema.parse(all), null, "\t")}\n`,
			),
		);
		return saving;
	};
	const worker = async () => {
		while (next < items.length) {
			const item = items[next++];
			const source = styleSources[item.source];
			const textHash = createHash("sha256").update(item.text).digest("hex");
			const kept = earlier.get(`${item.source}/${item.slug}`);
			const file = join(OUT, "styles", item.source, `${item.slug}.md`);
			const unchanged = kept?.textHash === textHash && existsSync(file);
			let text = item.text;
			let name = item.name;
			let summary: Awaited<ReturnType<typeof summarise>>;
			try {
				if (item.translate) {
					if (unchanged) {
						const saved = readFileSync(file, "utf8");
						text = saved.slice(saved.indexOf("-->\n\n") + 5);
					} else {
						called++;
						text = (
							await ask(
								key,
								item.nameZh ?? item.slug,
								TRANSLATE,
								item.text,
								16_000,
							)
						).trim();
					}
					// "# 15_raytrace · 1993 Early Ray-Traced CGI": drop a leading card id.
					name = text
						.split("\n")[0]
						.replace(/^#\s*(\d\d_[a-z0-9_]+\s*·\s*)?/, "")
						.trim()
						.slice(0, 120);
				}
				summary = unchanged
					? kept
					: (called++, await summarise(key, name, text));
			} catch (error) {
				failed.push(`${item.source}/${item.slug}`);
				console.log(
					`FAILED ${item.source}/${item.slug}: ${(error as Error).message}`,
				);
				continue;
			}
			entries.push(
				catalogueEntrySchema.parse({
					source: item.source,
					slug: item.slug,
					version: item.version,
					textHash,
					name,
					nameZh: item.nameZh,
					category: item.category,
					line: item.line ?? summary.line,
					uses: item.uses,
					path: item.path,
					author: item.author,
					formats: summary.formats,
					worksAs: summary.worksAs,
					storyRules: summary.storyRules,
					visualPromptFragments: summary.visualPromptFragments,
					negativeConstraints: summary.negativeConstraints,
				}),
			);
			const link = item.path
				? `${source.url}/blob/${item.version}/${item.path}`
				: `${source.url}/tree/${item.version}/styles/${item.slug}`;
			await writeFile(
				file,
				`<!-- ${name}${item.author ? ` by ${item.author}, in` : " from"} ${source.credit}, ${link}. ${source.licence} (${source.licenceUrl}). ${item.translate ? `Translated from Chinese by ${unchanged ? "an earlier run" : model}.` : "Unchanged copy."} -->\n\n${text}`,
			);
			// Posters (CC BY 4.0): 480 px WebP instead of the ~180 KB 1920 px originals.
			if (item.poster)
				execFileSync("cwebp", [
					"-quiet",
					"-q",
					"72",
					"-resize",
					"480",
					"0",
					item.poster,
					"-o",
					join(POSTERS, item.source, `${item.slug}.webp`),
				]);
			await save();
			console.log(
				`${entries.length}/${items.length} ${item.source}/${item.slug}${unchanged ? " (kept)" : ""}`,
			);
		}
	};
	await Promise.all(Array.from({ length: CONCURRENCY }, worker));

	await saving;
	const all = catalogueSchema.parse(
		JSON.parse(readFileSync(cataloguePath, "utf8")),
	);
	const count = (source: StyleSource) =>
		all.filter((entry) => entry.source === source).length;
	await writeFile(
		join(OUT, "NOTICE.md"),
		`# Style Library sources

The short versions in \`catalogue.json\` (one-line description, story rules, prompt fragments, constraints) are adapted from the style texts: summarised by a model at import and reviewed.

## Lemo-Opuscar

${count("opuscar")} styles from [${styleSources.opuscar.credit}](${styleSources.opuscar.url}), commit \`${OPUSCAR_COMMIT}\` (v2.0.0).

- The style texts in \`styles/opuscar/\` are unchanged copies of each \`STYLE.md\`, under [${styleSources.opuscar.licence}](${styleSources.opuscar.licenceUrl}), with the upstream's extra permission to use them for your own films, commercial films included.
- Contributed styles: *Memphis Diorama* by EianLu, in ${styleSources.opuscar.credit}; *Crayon World 3D* by 2nd1st, in ${styleSources.opuscar.credit}.
- The posters in \`public/style-library/opuscar/\` are resized copies of each style's demo-film poster, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Some show third-party material that keeps its own licence; see the upstream \`REUSE.toml\` and each demo's \`CREDITS\`.
- Putting these texts, whole or adapted, into a product or service run for commercial advantage needs Lemomo's commercial licence. They are kept out of the hosted trial.

## Anidoodle

${count("anidoodle")} style recipes from [${styleSources.anidoodle.credit}](${styleSources.anidoodle.url}), commit \`${ANIDOODLE_COMMIT}\`, \`${ANIDOODLE_DIR}/\`.

- Copyright 2026 Alex Greenshpun, under the [${styleSources.anidoodle.licence}](${styleSources.anidoodle.licenceUrl}). The texts in \`styles/anidoodle/\` are unchanged copies.
- Its NOTICE: "anidoodle. Copyright 2026 Alex Greenshpun. This product includes software developed as an original work, licensed under the Apache License, Version 2.0." Its third-party sections cover a sound pack and a reference image, neither of which is taken here.
- They describe the upstream's own renderer (file names such as \`blueprint.ts\`); that renderer is not included here.

## huashu-art-motion

${count("huashu")} art-history style cards from [${styleSources.huashu.credit}](${styleSources.huashu.url}), commit \`${HUASHU_COMMIT}\`, \`${HUASHU_DIR}/\`.

- Copyright (c) 2026 alchaincyf, under the [${styleSources.huashu.licence} licence](${styleSources.huashu.licenceUrl}).
- The texts in \`styles/huashu/\` are English translations of the Chinese cards, made by a model at import. The original wording is upstream.
- Left out: ${HUASHU_SKIP.join(", ")} (they imitate a living franchise, studio or artist), and cards 38 and later, which the upstream index rates as unfinished research.
`,
	);
	console.log(
		`Done: ${all.length} styles in the catalogue, ${called} model calls with ${model}.`,
	);
	if (failed.length) {
		console.log(`Not done (run again to retry): ${failed.join(", ")}`);
		process.exitCode = 1;
	}
}

await main();
