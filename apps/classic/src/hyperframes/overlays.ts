import { createHash } from "node:crypto";
import {
	copyFile,
	mkdir,
	readFile,
	rename,
	stat,
	writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { OVERLAY_TEXT_MAX, overlayBlocks } from "@/editing/contract";
import { HYPERFRAMES_PACKAGE, type RunCli } from "./agent-tools";

/** One card or callout to render (plan 29 · E6). */
export const overlayRequestSchema = z
	.object({
		block: z.enum(overlayBlocks),
		text: z.string().trim().min(1).max(OVERLAY_TEXT_MAX),
		seconds: z.number().min(0.5).max(30),
		width: z.number().int().min(240).max(3840),
		height: z.number().int().min(240).max(3840),
	})
	.strict();
export type OverlayRequest = z.infer<typeof overlayRequestSchema>;

// Copies of four registry blocks with their text, length and frame size left as
// placeholders; see overlay-blocks/NOTICE.md.
const BLOCKS_DIR = join(process.cwd(), "src", "hyperframes", "overlay-blocks");
const FONT = join("assets", "fonts", "Caveat-700-latin.woff2");
const RENDER = join("renders", "overlay.webm");

/** Seconds as rendered: hundredths, so the cache key and the clip agree. */
export const overlaySeconds = (seconds: number) =>
	Math.round(seconds * 100) / 100;

/** The block's page with the request filled in; the text only ever lands in a script as JSON. */
export function fillOverlayTemplate(template: string, request: OverlayRequest) {
	return template
		.replaceAll("__WIDTH__", String(request.width))
		.replaceAll("__HEIGHT__", String(request.height))
		.replaceAll("__SECONDS__", String(overlaySeconds(request.seconds)))
		.replaceAll(
			"__TEXT__",
			JSON.stringify(request.text)
				.replaceAll("<", "\\u003c")
				.replaceAll(" ", "\\u2028")
				.replaceAll(" ", "\\u2029"),
		);
}

/** Same request and block page, same key: a render is reused rather than made again. */
export function overlayKey(request: OverlayRequest, template: string) {
	return createHash("sha256")
		.update(
			JSON.stringify([
				HYPERFRAMES_PACKAGE,
				template,
				request.block,
				request.text,
				overlaySeconds(request.seconds),
				request.width,
				request.height,
			]),
		)
		.digest("hex")
		.slice(0, 20);
}

/** Renders a page as a transparent WebM in `dir`, or returns the one already there. */
export async function renderComposition({
	dir,
	html,
	name,
	runCli,
	signal,
	prepare,
}: {
	dir: string;
	html: string;
	/** What to call it when the render fails. */
	name: string;
	runCli: RunCli;
	signal: AbortSignal;
	/** Puts the page's other files in place. */
	prepare?: () => Promise<void>;
}) {
	const output = join(dir, RENDER);
	if (await stat(output).catch(() => null)) return output;
	await mkdir(dir, { recursive: true });
	await writeFile(join(dir, "index.html"), html);
	await prepare?.();
	// Rendered under another name and moved, so a failed render is never reused.
	const partial = join("renders", "partial.webm");
	const result = await runCli(
		["render", ".", "--format", "webm", "--quiet", "-o", partial],
		{ cwd: dir, signal, timeout: 300_000 },
	);
	if (result.code !== 0 || !(await stat(join(dir, partial)).catch(() => null)))
		throw new Error(
			`HyperFrames could not render the ${name} overlay. ${result.stderr.trim().slice(-400)}`,
		);
	await rename(join(dir, partial), output);
	return output;
}

/** Renders the overlay as a transparent WebM in the workspace; returns its path and cache key. */
export async function renderOverlay(
	request: OverlayRequest,
	{
		root,
		runCli,
		signal,
		blocksDir = BLOCKS_DIR,
	}: { root: string; runCli: RunCli; signal: AbortSignal; blocksDir?: string },
) {
	const template = await readFile(
		join(blocksDir, `${request.block}.html`),
		"utf8",
	);
	const key = overlayKey(request, template);
	const dir = join(root, "overlays", key);
	const path = await renderComposition({
		dir,
		html: fillOverlayTemplate(template, request),
		name: request.block,
		runCli,
		signal,
		prepare: async () => {
			await mkdir(join(dir, "assets", "fonts"), { recursive: true });
			await copyFile(join(blocksDir, FONT), join(dir, FONT));
		},
	});
	return { path, key };
}
