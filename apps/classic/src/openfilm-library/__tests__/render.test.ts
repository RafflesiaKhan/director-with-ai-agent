import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { libraryVisuals } from "../catalogue";
import { findPage, pageComposition, renderPage } from "../render";

const pagesDir = join(import.meta.dir, "..", "pages");
const roots: string[] = [];
afterEach(async () => {
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});
const request = (patch = {}) => ({
	id: "text/title-stagger",
	texts: {},
	colors: {},
	seconds: 3,
	width: 640,
	height: 360,
	...patch,
});
const signal = AbortSignal.timeout(5000);

test("every page can be prepared, cannot reach outside, and changed words stay words", async () => {
	for (const item of libraryVisuals) {
		if (!("page" in item)) continue;
		const html = await readFile(
			join(pagesDir, `${item.id.replace("/", "-")}.html`),
			"utf8",
		);
		const nasty = `</script><script>bad()</script> $& "x"`;
		const at = item.texts[0]?.at;
		const page = pageComposition(html, {
			...request({ id: item.id }),
			texts: at ? { [at]: nasty } : {},
		});
		expect(page).toContain("Content-Security-Policy");
		expect(page.indexOf("Content-Security-Policy")).toBeLessThan(
			page.indexOf("<script"),
		);
		expect(page).not.toContain("<script>bad()");
		expect(page.match(/data-composition-id/g)).toHaveLength(1);
		expect(page).toContain("window.__timelines.page");
	}
});

test("the same request renders once, and a failed render is not kept", async () => {
	const root = await mkdtemp(join(tmpdir(), "library-render-"));
	roots.push(root);
	let runs = 0;
	let works = false;
	const runCli = async (_args: string[], options: { cwd?: string }) => {
		runs++;
		if (works) {
			const folder = join(options.cwd ?? "", "renders");
			await mkdir(folder, { recursive: true });
			await writeFile(join(folder, "partial.webm"), "clip");
		}
		return { code: works ? 0 : 1, stdout: "", stderr: "no browser" };
	};
	const options = { root, runCli, signal, pagesDir } as unknown as Parameters<
		typeof renderPage
	>[1];
	await expect(renderPage(request(), options)).rejects.toThrow("no browser");
	works = true;
	const first = await renderPage(request(), options);
	const again = await renderPage(request(), options);
	expect(again).toEqual(first);
	expect(runs).toBe(2);
	const other = await renderPage(request({ seconds: 4 }), options);
	expect(other.key).not.toBe(first.key);
});

test("only the page's own words and colours can be changed", async () => {
	const options = {
		root: "/nowhere",
		runCli: async () => ({ code: 0, stdout: "", stderr: "" }),
		signal,
		pagesDir,
	} as unknown as Parameters<typeof renderPage>[1];
	await expect(
		renderPage(request({ texts: { script: "x" } }), options),
	).rejects.toThrow("no such words");
	await expect(
		renderPage(request({ colors: { "--other": "#ffffff" } }), options),
	).rejects.toThrow("no such colour");
	expect(findPage("filter/teal-orange")).toBeUndefined();
});
