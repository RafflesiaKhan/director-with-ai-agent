import { expect, test } from "bun:test";
import { mkdtemp, readFile, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { overlayBlocks } from "@/editing/contract";
import type { RunCli } from "./agent-tools";
import {
	fillOverlayTemplate,
	type OverlayRequest,
	overlayKey,
	renderOverlay,
} from "./overlays";

const BLOCKS = join(process.cwd(), "src", "hyperframes", "overlay-blocks");
const request = (fields: Partial<OverlayRequest> = {}): OverlayRequest => ({
	block: "hw-title",
	text: "Why can't you stop?",
	seconds: 2,
	width: 1080,
	height: 1920,
	...fields,
});

test("every block fills its size, length and text, with none of the originals left", async () => {
	for (const block of overlayBlocks) {
		const page = fillOverlayTemplate(
			await readFile(join(BLOCKS, `${block}.html`), "utf8"),
			request({ block, seconds: 2.345, width: 1000, height: 1500 }),
		);
		expect(page).not.toMatch(/__(WIDTH|HEIGHT|SECONDS|TEXT)__/);
		expect(page).not.toMatch(/1920|1080/);
		expect(page).toContain('data-width="1000"');
		expect(page).toContain('data-height="1500"');
		expect(page).toContain('data-duration="2.35"');
		expect(page).toContain(JSON.stringify("Why can't you stop?"));
	}
});

test("text can never close the script it lands in", () => {
	const page = fillOverlayTemplate(
		"var t = __TEXT__;",
		request({ text: '</script><script>alert("x")' }),
	);
	expect(page).toBe('var t = "\\u003c/script>\\u003cscript>alert(\\"x\\")";');
});

test("the cache key follows the request and the block's page", () => {
	const key = (fields: Partial<OverlayRequest> = {}, page = "p") =>
		overlayKey(request(fields), page);
	expect(key()).toBe(key({ seconds: 2.001 }));
	expect(key()).not.toBe(key({ text: "Other" }));
	expect(key()).not.toBe(key({ width: 1920, height: 1080 }));
	expect(key()).not.toBe(key({}, "edited page"));
});

test("renders once, reuses the render, and never caches a failure", async () => {
	const root = await mkdtemp(join(tmpdir(), "overlay-"));
	const calls: string[][] = [];
	let fail = false;
	const runCli: RunCli = async (args, { cwd }) => {
		calls.push(args);
		if (fail) return { code: 1, stdout: "", stderr: "Chrome crashed" };
		await mkdir(join(cwd, "renders"), { recursive: true });
		await writeFile(join(cwd, args[args.length - 1]), "webm");
		return { code: 0, stdout: "", stderr: "" };
	};
	const signal = new AbortController().signal;
	const { path, key } = await renderOverlay(request(), {
		root,
		runCli,
		signal,
	});
	const page = await readFile(join(BLOCKS, "hw-title.html"), "utf8");
	expect(key).toBe(overlayKey(request(), page));
	const dir = join(root, "overlays", key);
	expect(path).toBe(join(dir, "renders", "overlay.webm"));
	expect(calls[0].slice(0, 4)).toEqual(["render", ".", "--format", "webm"]);
	expect(await readFile(join(dir, "index.html"), "utf8")).toContain(
		"Why can't you stop?",
	);
	expect(
		(await readFile(join(dir, "assets", "fonts", "Caveat-700-latin.woff2")))
			.length,
	).toBeGreaterThan(0);
	await renderOverlay(request(), { root, runCli, signal });
	expect(calls).toHaveLength(1);

	fail = true;
	const other = request({ text: "Broken" });
	await expect(renderOverlay(other, { root, runCli, signal })).rejects.toThrow(
		"HyperFrames could not render the hw-title overlay. Chrome crashed",
	);
	fail = false;
	await renderOverlay(other, { root, runCli, signal });
	expect(calls).toHaveLength(3);
});
