import type { TextGradient, TextShadow } from "@/text/look";
import type { MotionValues } from "./motion-values";

export const LICENSE_URLS = {
	"CC0-1.0": "https://creativecommons.org/publicdomain/zero/1.0/",
	MIT: "https://opensource.org/license/mit",
	"CC-BY-4.0": "https://creativecommons.org/licenses/by/4.0/",
	"OFL-1.1": "https://openfontlicense.org/",
} as const;
export type LibraryLicense = keyof typeof LICENSE_URLS;

interface LibraryItemBase {
	/** The id in the OpenFilm library, such as "transition/doors". */
	id: string;
	name: string;
	tags: string[];
	license: LibraryLicense;
}

export interface LibraryAudio extends LibraryItemBase {
	kind: "sound" | "music";
	sha256: string;
	extension: string;
	seconds: number;
	loop: boolean;
	bpm?: number;
	/** 1 is quiet and slow, 5 is loud and busy. */
	energy?: number;
}

export interface LibraryEmoji extends LibraryItemBase {
	kind: "emoji";
	sha256: string;
}

export interface LibraryMotion extends LibraryItemBase {
	kind: "clip-motion" | "text-motion";
	slot: "in" | "loop" | "out";
	about: string;
	motion: MotionValues;
}

export interface LibraryMove extends LibraryItemBase {
	kind: "move";
	about: string;
	in: MotionValues;
	out: MotionValues;
}

export interface LibraryTextStyle extends LibraryItemBase {
	kind: "text-style";
	about: string;
	look: {
		color: string;
		bold: boolean;
		italic: boolean;
		font: "display" | "playful" | "serif" | "plain";
		letterSpacing: number;
		box?: { color: string; radius: number };
		outline?: { color: string; widthRatio: number };
		shadows?: TextShadow[];
		gradient?: TextGradient;
	};
}

/** OpenFilm's grade: a colour mix, a saturation and tone curves of 17 points. */
export interface LibraryGrade {
	mix?: number[];
	sat?: number;
	all?: number[];
	r?: number[];
	g?: number[];
	b?: number[];
}
export interface LibraryFilter extends LibraryItemBase {
	kind: "filter";
	about: string;
	grade: LibraryGrade;
}

export type LibraryPageKind = "transition" | "title" | "overlay" | "sticker";
export interface LibraryPage extends LibraryItemBase {
	kind: LibraryPageKind;
	about: string;
	seconds: number;
	/** The checksum of the page in `pages/`. */
	page: string;
	/** The checksum of the short preview video. */
	preview: string;
	/** A frame size other than the project's, and the share of the frame's height it fills. */
	size?: { width: number; height: number; fit: number };
	blend?: "screen";
	texts: { name: string; at: string; text: string }[];
	colors: { name: string; css: string; color: string }[];
}

export type LibraryVisual =
	| LibraryMotion
	| LibraryMove
	| LibraryTextStyle
	| LibraryFilter
	| LibraryPage;
export type LibraryItem = LibraryAudio | LibraryEmoji | LibraryVisual;
