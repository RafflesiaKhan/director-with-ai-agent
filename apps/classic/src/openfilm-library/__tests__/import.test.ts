import { expect, test } from "bun:test";
import {
	checked,
	describeChanges,
	hexColor,
	pageProblem,
	parseGradient,
	parseShadows,
	refusal,
	sha256,
	type SourceItem,
	toAudio,
	toMove,
	toPage,
	toTextMotion,
	toTextStyle,
} from "../import";
import { easeAt, easedStops, parseMotion } from "../motion-values";

const item = (patch: Partial<SourceItem> = {}): SourceItem => ({
	id: "sound/test",
	name: { en: "Test" },
	by: "openfilm",
	license: "CC0-1.0",
	source: { kind: "own" },
	durationMs: 1200,
	files: { "a.mp3": { sha256: "s", bytes: 1 } },
	...patch,
});

test("only OpenFilm's own items with an accepted licence are taken", () => {
	expect(refusal(item())).toBeNull();
	expect(refusal(item({ by: "someone" }))).toContain("someone");
	expect(refusal(item({ license: undefined }))).toContain("missing");
	expect(refusal(item({ license: "CC-BY-NC-4.0" }))).toContain("NC");
	expect(refusal(item({ source: { kind: "third-party" } }))).toContain(
		"third-party",
	);
});

test("a file that does not match its checksum is refused", () => {
	expect(checked("words", sha256("words"), "x")).toBe("words");
	expect(() => checked("other", sha256("words"), "x")).toThrow("checksum");
});

test("an update names what was added, changed and removed", () => {
	const row = (id: string, name: string) => ({ id, name });
	expect(
		describeChanges(
			[row("a", "1"), row("b", "1"), row("c", "1")],
			[row("a", "1"), row("b", "2"), row("d", "1")],
		),
	).toEqual({ added: ["d"], changed: ["b"], removed: ["c"] });
});

test("audio keeps its length, licence and checksum", () => {
	expect(toAudio(item({ loop: true }), "sound")).toMatchObject({
		seconds: 1.2,
		license: "CC0-1.0",
		sha256: "s",
		extension: "mp3",
		loop: true,
	});
	expect(toAudio(item({ files: {} }), "sound")).toBeNull();
});

test("CSS motion becomes our values, and anything we cannot do is refused", () => {
	const motion = (body: string) =>
		parseMotion({ body, ease: "ease-out", seconds: 0.5 });
	expect(motion("from { translate: -30vw 10vh; opacity: 0 }")?.tracks).toEqual({
		x: [
			[0, -0.3],
			[1, 0],
		],
		y: [
			[0, 0.1],
			[1, 0],
		],
		opacity: [
			[0, 0],
			[1, 1],
		],
	});
	expect(
		motion("0%, 50% { rotate: y -90deg } 100% { rotate: y 0deg }")?.tracks,
	).toEqual({
		scaleX: [
			[0, 0],
			[0.5, 0],
			[1, 1],
		],
	});
	expect(motion("from { clip-path: inset(0 100% 0 0) }")).toBeNull();
	expect(motion("from { filter: brightness(2) }")).toBeNull();
});

test("easing starts and ends in place and follows the CSS curve", () => {
	expect(easeAt([0.42, 0, 0.58, 1], 0.5)).toBeCloseTo(0.5, 3);
	expect(easeAt([0.34, 1.56, 0.64, 1], 0.7)).toBeGreaterThan(1);
	const stops = easedStops(
		[
			[0, 0],
			[1, 10],
		],
		[0, 0, 0.58, 1],
		8,
	);
	expect(stops).toHaveLength(9);
	expect(stops[0]).toEqual([0, 0]);
	expect(stops[8]).toEqual([1, 10]);
});

test("transitions we already have or cannot show are left out", () => {
	const motion = {
		in: { body: "from { scale: 2 }", ease: "linear", secs: 0.3 },
		out: { body: "to { scale: 2 }", ease: "linear", secs: 0.3 },
	};
	expect(toMove(item({ id: "transition/cut-x", motion }))).not.toBeNull();
	expect(toMove(item({ id: "transition/move-push-left", motion }))).toBeNull();
	expect(toMove(item({ id: "transition/move-zoom-in", motion }))).toBeNull();
});

test("text motions and word art become our text settings", () => {
	expect(
		toTextMotion(
			item({
				name: { en: "Rise in" },
				slot: "in",
				vars: { "--in": "rise", "--in-time": "0.6s" },
			}),
		),
	).toMatchObject({ name: "Rise", slot: "in", motion: { seconds: 0.6 } });
	expect(
		toTextMotion(item({ slot: "in", vars: { "--in": "type" } })),
	).toBeNull();
	expect(parseShadows("0 0.1em 0 #9e0040")).toEqual([
		{ x: 0, y: 0.1, blur: 0, color: "#9e0040" },
	]);
	expect(
		parseShadows("drop-shadow(0 0 0.06em #ff2fd0) drop-shadow(0 0 0.25em red)"),
	).toHaveLength(1);
	expect(hexColor("rgba(0,0,0,0.55)")).toBe("#0000008c");
	expect(parseGradient("linear-gradient(90deg, #fff, #000 60%, red)")).toEqual({
		angle: 90,
		stops: [
			{ at: 0, color: "#ffffff" },
			{ at: 0.6, color: "#000000" },
			{ at: 1, color: "red" },
		],
	});
	expect(
		toTextStyle(
			item({
				vars: { "--color": "#ffd400", "--stroke": "0.14em", "--weight": "400" },
			}),
		)?.look,
	).toMatchObject({
		color: "#ffd400",
		bold: false,
		outline: { widthRatio: 0.14 },
	});
});

const html = `<style>:root { --color: #abc; }</style><div class="t">Hello <b>you</b></div><script>window.film = {}</script>`;
test("a page that could reach outside is refused", () => {
	expect(pageProblem(html)).toBeNull();
	expect(pageProblem(`${html}<script>fetch("/x")</script>`)).toContain("fetch");
	expect(pageProblem(`${html}<img src="https://example.com/a">`)).toContain(
		"outside",
	);
	expect(pageProblem(`${html}<script src="a.js"></script>`)).toContain("file");
	expect(pageProblem("<p>nothing</p>")).toContain("window.film");
});

test("a page's words and colours can be changed", async () => {
	const page = await toPage(
		item({
			src: "a.html",
			files: {
				"files/a.html": { sha256: "p", bytes: 1 },
				"preview.mp4": { sha256: "v", bytes: 1 },
			},
		}),
		"title",
		html,
		JSON.stringify({
			clip: {
				style: "mix-blend-mode: screen",
				attrs: {
					"data-props": JSON.stringify([
						{ name: "Text", type: "text", at: ".t" },
						{ name: "Color", type: "var", var: "--color" },
					]),
				},
			},
		}),
	);
	expect(page).toMatchObject({
		texts: [{ name: "Text", at: ".t", text: "Hello you" }],
		colors: [{ css: "--color", color: "#aabbcc" }],
		blend: "screen",
	});
});
