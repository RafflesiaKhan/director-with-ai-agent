import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { HYPERFRAMES_PACKAGE, type RunCli } from "@/hyperframes/agent-tools";
import { renderComposition } from "@/hyperframes/overlays";
import { libraryVisuals } from "./catalogue";
import type { PageRequest } from "./page-request";
import { SET_PAGE_WORDS } from "./page-words";
import type { LibraryPage } from "./types";

// Server only.
const PAGES_DIR = join(process.cwd(), "src", "openfilm-library", "pages");
const FPS = 30;

export function findPage(id: string): LibraryPage | undefined {
	return libraryVisuals.find(
		(item): item is LibraryPage => item.id === id && "page" in item,
	);
}

const inScript = (value: unknown) =>
	JSON.stringify(value)
		.replaceAll("<", "\\u003c")
		.replaceAll("\u2028", "\\u2028")
		.replaceAll("\u2029", "\\u2029");

/**
 * An OpenFilm page as a HyperFrames composition. OpenFilm pages draw any moment when asked
 * through `window.film.frame(t)` and leave their CSS animations to the host, so a small
 * timeline does both. The page may not load anything from outside its own folder.
 */
export function pageComposition(html: string, request: PageRequest) {
	const { width, height, seconds } = request;
	// Some pages ask for a Chinese typeface first, which draws Latin words poorly.
	html = html.replace(
		/(font(?:-family)?:\s*)(['"])PingFang SC/g,
		"$1$2Avenir Next$2, $2Helvetica Neue$2, $2PingFang SC",
	);
	const head = `<meta http-equiv="Content-Security-Policy" content="default-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob:"><script>window.filmHost=true;</script><style>html,body{width:${width}px;height:${height}px}</style>`;
	// Before the page's own script, so that it works with the new words.
	const setup = `<script>${SET_PAGE_WORDS}
(function(){
var texts=${inScript(request.texts)},colors=${inScript(request.colors)};
if(Object.keys(texts).length)setPageWords(texts);
Object.keys(colors).forEach(function(name){document.documentElement.style.setProperty(name,colors[name]);});
})();</script>`;
	const timeline = `<script>(function(){
var now=0,D=${seconds};
function draw(t){now=Math.min(D,Math.max(0,t||0));document.getAnimations().forEach(function(a){a.pause();a.currentTime=now*1000;});window.film.frame(now);}
var tl={duration:function(){return D},totalDuration:function(){return D},time:function(t){if(t===undefined)return now;draw(t);return tl},totalTime:function(t){return tl.time(t)},seek:function(t){draw(t);return tl},progress:function(x){if(x===undefined)return now/D;draw(x*D);return tl},pause:function(t){if(typeof t==="number")draw(t);return tl},play:function(){return tl},paused:function(){return true},timeScale:function(){return tl},getChildren:function(){return[]},add:function(){return tl},eventCallback:function(){return tl},kill:function(){}};
window.__timelines=window.__timelines||{};window.__timelines.page=tl;draw(0);
})();</script>`;
	const open = `<div id="page" data-composition-id="page" data-start="0" data-duration="${seconds}" data-fps="${FPS}" data-width="${width}" data-height="${height}" style="position:relative;width:${width}px;height:${height}px;overflow:hidden">`;
	const clip = `<div class="clip" data-start="0" data-duration="${seconds}" data-track-index="0" style="position:absolute;width:1px;height:1px;opacity:0"></div></div>`;
	const body = html.indexOf("<body");
	const start = html.indexOf(">", body) + 1;
	const script = html.indexOf("<script", start);
	const end = html.lastIndexOf("</body>");
	return [
		html.slice(0, start).replace("<head>", () => `<head>${head}`),
		open,
		html.slice(start, script),
		setup,
		html.slice(script, end),
		clip,
		timeline,
		html.slice(end),
	].join("");
}

/** Renders the page as a transparent clip; the same request is only ever rendered once. */
export async function renderPage(
	request: PageRequest,
	{
		root,
		runCli,
		signal,
		pagesDir = PAGES_DIR,
	}: { root: string; runCli: RunCli; signal: AbortSignal; pagesDir?: string },
) {
	const page = findPage(request.id);
	if (!page) throw new Error("That item is not in the library.");
	for (const at of Object.keys(request.texts))
		if (!page.texts.some((text) => text.at === at))
			throw new Error("That item has no such words.");
	for (const css of Object.keys(request.colors))
		if (!page.colors.some((color) => color.css === css))
			throw new Error("That item has no such colour.");
	const html = await readFile(
		join(pagesDir, `${page.id.replace("/", "-")}.html`),
		"utf8",
	);
	if (createHash("sha256").update(html).digest("hex") !== page.page)
		throw new Error("The saved page was changed; import the library again.");
	const composition = pageComposition(html, request);
	const key = createHash("sha256")
		.update(JSON.stringify([HYPERFRAMES_PACKAGE, composition]))
		.digest("hex")
		.slice(0, 20);
	const path = await renderComposition({
		dir: join(root, "renders", key),
		html: composition,
		name: page.name,
		runCli,
		signal,
	});
	return { path, key };
}
