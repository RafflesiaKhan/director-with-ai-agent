import { createHash } from "node:crypto";
import type { TextGradient, TextShadow } from "../text/look";
import { parseMotion, type MotionValues } from "./motion-values";
import {
	LICENSE_URLS,
	type LibraryAudio,
	type LibraryEmoji,
	type LibraryFilter,
	type LibraryGrade,
	type LibraryItem,
	type LibraryLicense,
	type LibraryMotion,
	type LibraryMove,
	type LibraryPage,
	type LibraryPageKind,
	type LibraryTextStyle,
} from "./types";

// Turns OpenFilm's own lists into our catalogue. Used by scripts/import-openfilm-library.ts;
// it never runs in the app.

export interface SourceFile {
	sha256: string;
	bytes: number;
}
export interface SourceItem {
	id: string;
	name: { en: string };
	about?: string;
	tags?: string[];
	by: string;
	durationMs?: number;
	files: Record<string, SourceFile>;
	license?: string;
	source?: { kind?: string; url?: string; name?: string };
	loop?: boolean;
	bpm?: number;
	energy?: number;
	motion?: Partial<
		Record<"in" | "out" | "loop", { body: string; ease: string; secs: number }>
	>;
	slot?: "in" | "loop" | "out";
	vars?: Record<string, string>;
	grade?: LibraryGrade;
	src?: string;
	w?: number;
	h?: number;
	fit?: number;
}

export const sha256 = (data: string | Uint8Array) =>
	createHash("sha256").update(data).digest("hex");

/** The file's bytes, refused when they are not what the list promised. */
export function checked<T extends string | Uint8Array>(
	data: T,
	expected: string,
	name: string,
): T {
	if (sha256(data) !== expected) throw new Error(`Wrong checksum: ${name}`);
	return data;
}

/** Why an item may not be used, or null when its source and licence are fine. */
export function refusal(item: SourceItem): string | null {
	if (item.by !== "openfilm") return `published by ${item.by}`;
	if (!item.license || !(item.license in LICENSE_URLS))
		return `licence ${item.license ?? "missing"}`;
	if (item.source?.kind === "third-party" && item.license !== "MIT")
		return "third-party source";
	return null;
}

/** Ones that look the same as what the editor already has; ours stay. */
const DUPLICATES = new Set([
	"animation/in-fade",
	"animation/in-zoom",
	"animation/in-pop",
	"animation/in-slide-left",
	"animation/in-slide-right",
	"animation/out-fade",
	"animation/out-zoom",
	"animation/out-slide-left",
	"animation/out-slide-right",
	"animation/loop-ken-burns",
	"transition/move-push-left",
	"transition/move-push-right",
	"text/in-fade",
	"text/out-fade-out",
	"text/style-body",
	"text/style-title",
	"text/style-subtitle",
	"text/style-elegant",
	"text/style-lower",
]);

/** Watched once and left out: cut off mid-fade, cropped, or words outside their box. */
const POOR = new Set([
	"transition/smoke",
	"sticker/rec",
	"text/chat-thread",
	"text/shop-specs",
]);

/**
 * Movement transitions that need both clips on screen at once. Our clips play one after
 * the other, so these would show black or jump.
 */
const NEEDS_OVERLAP = new Set([
	"transition/move-blur-dissolve",
	"transition/move-slide-left",
	"transition/move-slide-right",
	"transition/move-slide-up",
	"transition/move-slide-down",
	"transition/move-zoom-in",
	"transition/move-zoom-out",
	"transition/move-blur-rush",
	"transition/move-squeeze",
]);

/** Names already taken by another item or by one of the editor's own. */
const NAMES: Record<string, string> = {
	"animation/in-drop": "Bouncy drop",
	"animation/in-rise": "Soft rise",
	"transition/cut-zoom-through": "Fast zoom",
	"transition/move-spin": "Big spin",
};

const base = (item: SourceItem) => ({
	id: item.id,
	name: NAMES[item.id] ?? item.name.en,
	tags: item.tags ?? [],
	license: item.license as LibraryLicense,
});
const seconds = (item: SourceItem) => (item.durationMs ?? 0) / 1000;

export function toAudio(
	item: SourceItem,
	kind: LibraryAudio["kind"],
): LibraryAudio | null {
	const [name, file] =
		Object.entries(item.files).find(([path]) => /\.(mp3|m4a)$/.test(path)) ??
		[];
	if (!name || !file || !item.durationMs) return null;
	return {
		...base(item),
		kind,
		sha256: file.sha256,
		extension: name.slice(name.lastIndexOf(".") + 1),
		seconds: seconds(item),
		loop: item.loop === true,
		...(item.bpm ? { bpm: item.bpm } : {}),
		...(item.energy ? { energy: item.energy } : {}),
	};
}

export function toEmoji(item: SourceItem): LibraryEmoji | null {
	const file = item.files["files/emoji.png"];
	return file && { ...base(item), kind: "emoji", sha256: file.sha256 };
}

export function toClipMotion(item: SourceItem): LibraryMotion | null {
	if (DUPLICATES.has(item.id)) return null;
	for (const slot of ["in", "loop", "out"] as const) {
		const source = item.motion?.[slot];
		if (!source) continue;
		const motion = parseMotion({ ...source, seconds: source.secs });
		return motion
			? {
					...base(item),
					kind: "clip-motion",
					slot,
					about: item.about ?? "",
					motion,
				}
			: null;
	}
	return null;
}

export function toMove(item: SourceItem): LibraryMove | null {
	if (DUPLICATES.has(item.id) || NEEDS_OVERLAP.has(item.id)) return null;
	const read = (side: "in" | "out"): MotionValues | null => {
		const source = item.motion?.[side];
		return source ? parseMotion({ ...source, seconds: source.secs }) : null;
	};
	const enter = read("in");
	const leave = read("out");
	return enter && leave
		? {
				...base(item),
				kind: "move",
				about: item.about ?? "",
				in: enter,
				out: leave,
			}
		: null;
}

const TEXT_IN = "cubic-bezier(.2, .8, .2, 1)";
const TEXT_OUT = "cubic-bezier(.6, 0, .8, .2)";
/**
 * What OpenFilm's text page (CC0) does for each named motion; its list only gives the name.
 * Wipe and typewriter uncover the words, which our text cannot do, so they are left out.
 */
const TEXT_MOTIONS: Record<string, string> = {
	rise: "from { opacity: 0; translate: 0 0.2em }",
	drop: "from { opacity: 0; translate: 0 -0.2em }",
	pop: "0% { opacity: 0; scale: 0.4 } 70% { scale: 1.04 } 100% { scale: 1 }",
	zoom: "from { opacity: 0; scale: 0.8; filter: blur(6px) }",
	blur: "from { opacity: 0; filter: blur(14px) }",
	"slide-left": "from { opacity: 0; translate: -0.2em 0 }",
	"slide-right": "from { opacity: 0; translate: 0.2em 0 }",
	stamp:
		"0% { opacity: 0; scale: 0.6; rotate: -3deg } 60% { opacity: 1; scale: 1.04; rotate: 0deg } 100% { scale: 1 }",
	"spin-in": "from { opacity: 0; rotate: -6deg; scale: 0.6 }",
	"flip-in": "from { opacity: 0; rotate: x 90deg }",
	"bounce-in":
		"0% { opacity: 0; translate: 0 -0.2em } 55% { opacity: 1; translate: 0 0.06em } 75% { translate: 0 -0.03em } 100% { translate: 0 0 }",
	float: "50% { translate: 0 -0.12em }",
	pulse: "50% { scale: 1.04 }",
	wiggle: "25% { rotate: -2deg } 75% { rotate: 2deg }",
	shake:
		"20% { translate: -0.04em 0 } 40% { translate: 0.04em 0 } 60% { translate: -0.03em 0 } 80% { translate: 0.03em 0 }",
	breathe: "50% { opacity: 0.55 }",
	swing: "50% { rotate: 2deg }",
	flicker:
		"0%, 100% { opacity: 1 } 8% { opacity: 0.4 } 10% { opacity: 1 } 52% { opacity: 0.7 } 54% { opacity: 1 }",
	sink: "to { opacity: 0; translate: 0 0.2em }",
	lift: "to { opacity: 0; translate: 0 -0.2em }",
	shrink: "to { opacity: 0; scale: 0.4 }",
	"blur-out": "to { opacity: 0; filter: blur(14px) }",
	"zoom-out": "to { opacity: 0; scale: 0.8; filter: blur(6px) }",
};

export function toTextMotion(item: SourceItem): LibraryMotion | null {
	const slot = item.slot;
	const body = slot && TEXT_MOTIONS[item.vars?.[`--${slot}`] ?? ""];
	if (!slot || !body || DUPLICATES.has(item.id)) return null;
	const time = item.vars?.[`--${slot}-time`];
	const motion = parseMotion({
		body,
		ease: slot === "in" ? TEXT_IN : slot === "out" ? TEXT_OUT : "ease-in-out",
		seconds: time ? Number.parseFloat(time) : 1.6,
	});
	return (
		motion && {
			...base(item),
			// "Pop in" reads better than "Pop in in" next to an In heading.
			name: item.name.en.replace(/ (in|loop|out)$/i, "") || item.name.en,
			kind: "text-motion",
			slot,
			about: item.about ?? "",
			motion,
		}
	);
}

/** "0 0.1em 0 #fff, …" or "drop-shadow(…) …" as shares of the text size. */
export function parseShadows(value: string | undefined): TextShadow[] {
	if (!value || value === "none") return [];
	const pattern =
		/(-?[\d.]+)(?:em)?\s+(-?[\d.]+)(?:em)?\s+(-?[\d.]+)(?:em)?\s+(#[0-9a-f]{3,8}|rgba?\([^)]*\))/gi;
	return [...value.matchAll(pattern)].map(([, x, y, blur, color]) => ({
		x: Number(x),
		y: Number(y),
		blur: Number(blur),
		color: hexColor(color),
	}));
}

export function parseGradient(
	value: string | undefined,
): TextGradient | undefined {
	const match = value?.match(/^linear-gradient\((-?[\d.]+)deg,\s*(.+)\)$/);
	if (!match) return undefined;
	const parts = match[2].split(",").map((part) => part.trim().split(/\s+/));
	const last = parts.length - 1;
	return {
		angle: Number(match[1]),
		stops: parts.map(([color, at], index) => ({
			color: hexColor(color),
			at: at ? Number.parseFloat(at) / 100 : index / last,
		})),
	};
}

/** "#abc" or "rgba(…)" as the six or eight digits our colour fields use. */
export function hexColor(value: string): string {
	const short = value.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i);
	if (short)
		return `#${short
			.slice(1)
			.map((digit) => digit + digit)
			.join("")}`;
	const parts = value.match(/^rgba?\(([^)]+)\)$/)?.[1].split(",");
	if (!parts) return value;
	const digits = parts.map((part, index) =>
		Math.round(Number(part) * (index === 3 ? 255 : 1))
			.toString(16)
			.padStart(2, "0"),
	);
	return `#${digits.join("")}`;
}

export function toTextStyle(item: SourceItem): LibraryTextStyle | null {
	if (DUPLICATES.has(item.id)) return null;
	const vars = item.vars ?? {};
	const box = vars["--box"];
	// A stripe behind part of the letters has no matching setting.
	if (box?.includes("gradient")) return null;
	const family = vars["--font"] ?? "";
	const stroke = Number.parseFloat(vars["--stroke"] ?? "0");
	const gradient = parseGradient(vars["--fill"]);
	const shadows = [
		...parseShadows(vars["--shadow"]),
		...parseShadows(vars["--glow"]),
	];
	const color = vars["--color"] ?? "#ffffff";
	return {
		...base(item),
		kind: "text-style",
		about: item.about ?? "",
		look: {
			color:
				color === "transparent" && gradient
					? gradient.stops[0].color
					: hexColor(color),
			bold: Number(vars["--weight"] ?? 800) >= 600,
			italic: vars["--italic"] === "italic",
			font: family.includes("Smiley")
				? "display"
				: family.includes("KuaiLe")
					? "playful"
					: family.includes("Serif")
						? "serif"
						: "plain",
			letterSpacing: Number.parseFloat(vars["--spacing"] ?? "0.02"),
			...(box && box !== "transparent"
				? {
						box: {
							color: hexColor(box),
							radius: Number.parseFloat(vars["--box-radius"] ?? "0"),
						},
					}
				: {}),
			...(stroke
				? {
						outline: {
							color: hexColor(vars["--stroke-color"] ?? "#000000"),
							widthRatio: stroke,
						},
					}
				: {}),
			...(shadows.length ? { shadows } : {}),
			...(gradient ? { gradient } : {}),
		},
	};
}

export function toFilter(item: SourceItem): LibraryFilter | null {
	return item.grade
		? {
				...base(item),
				kind: "filter",
				about: item.about ?? "",
				grade: item.grade,
			}
		: null;
}

/** What a page may not do: reach the network, another window or saved data. */
export function pageProblem(html: string): string | null {
	const outside = html
		.match(/(?:https?:)?\/\/[a-z][^\s"'<>)]*/gi)
		?.find((url) => !url.includes("www.w3.org"));
	if (outside) return `outside address ${outside}`;
	const call = html.match(
		/\b(fetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|importScripts|import\(|localStorage|sessionStorage|indexedDB|document\.cookie|postMessage|window\.open|eval\(|new Function)/,
	);
	if (call) return `uses ${call[1]}`;
	if (/<(iframe|link|script[^>]+src|object|embed)\b/i.test(html))
		return "loads another file";
	return html.includes("window.film") ? null : "has no window.film";
}

/** The words inside the first element a page's own selector finds. */
export async function pageText(html: string, selector: string) {
	let depth = 0;
	let found = false;
	let text = "";
	await new HTMLRewriter()
		.on(selector, {
			element(element) {
				if (found) return;
				found = true;
				depth = 1;
				element.onEndTag(() => {
					depth = 0;
				});
			},
			text(chunk) {
				if (depth) text += chunk.text;
			},
		})
		.transform(new Response(html))
		.text();
	return text.replace(/\s+/g, " ").trim();
}

/** Pages that light up the picture; they only look right when their clip is set to Screen. */
const SCREEN = new Set([
	"effect/light-leak",
	"effect/lens-flare",
	"effect/light-rays",
	"transition/light-sweep",
	"transition/flare",
	"transition/film-burn-2",
]);

export async function toPage(
	item: SourceItem,
	kind: LibraryPageKind,
	html: string,
	saved: string,
): Promise<LibraryPage | null> {
	const page = item.files[`files/${item.src}`];
	const preview = item.files["preview.mp4"];
	if (!page || !preview || !item.durationMs || POOR.has(item.id)) return null;
	const clip = JSON.parse(saved || "{}").clip ?? {};
	const props = JSON.parse(clip.attrs?.["data-props"] ?? "[]") as {
		name: string;
		type: string;
		at?: string;
		var?: string;
	}[];
	const texts: LibraryPage["texts"] = [];
	const colors: LibraryPage["colors"] = [];
	for (const prop of props) {
		if (prop.type === "text" && prop.at) {
			const text = await pageText(html, prop.at);
			if (text) texts.push({ name: prop.name, at: prop.at, text });
		} else if (prop.type === "var" && prop.var) {
			const value = html.match(
				new RegExp(`${prop.var}:\\s*(#[0-9a-f]{6}|#[0-9a-f]{3})\\s*[;}]`, "i"),
			)?.[1];
			if (value) {
				colors.push({
					name: prop.name,
					css: prop.var,
					color: hexColor(value),
				});
			}
		}
	}
	return {
		...base(item),
		kind,
		about: item.about ?? "",
		seconds: seconds(item),
		page: page.sha256,
		preview: preview.sha256,
		...(item.w && item.h
			? { size: { width: item.w, height: item.h, fit: item.fit ?? 0.3 } }
			: {}),
		...(SCREEN.has(item.id) || /screen/.test(clip.style ?? "")
			? { blend: "screen" as const }
			: {}),
		texts,
		colors,
	};
}

/** Audio and emoji are thousands of short rows, so they are saved as plain lists. */
export const audioRow = (item: LibraryAudio) => [
	item.id,
	item.name,
	item.tags.join(" "),
	item.seconds,
	item.sha256,
	item.extension,
	item.loop ? 1 : 0,
	...(item.bpm || item.energy ? [item.energy ?? 0, item.bpm ?? 0] : []),
];
export const emojiRow = (item: LibraryEmoji) => [
	item.id,
	item.name,
	item.tags.join(" "),
	item.sha256,
];

/** What a person reads before accepting an update. */
export function describeChanges(
	before: Pick<LibraryItem, "id">[],
	after: Pick<LibraryItem, "id">[],
) {
	const old = new Map(before.map((item) => [item.id, JSON.stringify(item)]));
	const now = new Map(after.map((item) => [item.id, JSON.stringify(item)]));
	return {
		added: [...now.keys()].filter((id) => !old.has(id)),
		changed: [...now]
			.filter(([id, item]) => old.has(id) && old.get(id) !== item)
			.map(([id]) => id),
		removed: [...old.keys()].filter((id) => !now.has(id)),
	};
}
