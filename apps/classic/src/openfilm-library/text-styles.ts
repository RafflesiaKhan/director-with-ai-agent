import type { TextPreset } from "@/text/presets";
import { FONT_SIZE_SCALE_REFERENCE } from "@/text/typography";
import { DEFAULTS } from "@/timeline/defaults";
import { visualsOf } from "./catalogue";
import type { LibraryTextStyle } from "./types";

/** OpenFilm draws these with Chinese typefaces; these are the closest Latin ones we have. */
const FONTS: Record<
	LibraryTextStyle["look"]["font"],
	{ family: string; bold?: boolean }
> = {
	display: { family: "Anton", bold: false },
	playful: { family: "Baloo 2", bold: true },
	serif: { family: "Playfair Display" },
	plain: { family: "Montserrat" },
};
const FONT_SIZE = 9;

/** An OpenFilm word style as one of our own text styles, so it is added like the others. */
export function libraryTextPreset(
	{ id, name, look }: LibraryTextStyle,
	canvasHeight: number,
): TextPreset {
	const font = FONTS[look.font];
	return {
		id,
		name,
		sample: name,
		style: {
			content: name,
			fontFamily: font.family,
			fontWeight: (font.bold ?? look.bold) ? "bold" : "normal",
			fontStyle: look.italic ? "italic" : "normal",
			fontSize: FONT_SIZE,
			color: look.color,
			letterSpacing: Number(
				(
					look.letterSpacing *
					FONT_SIZE *
					(canvasHeight / FONT_SIZE_SCALE_REFERENCE)
				).toFixed(1),
			),
			...(look.box
				? {
						background: {
							...DEFAULTS.text.background,
							enabled: true,
							color: look.box.color,
							// Our corners are a share of the box's half height, which is about 0.7 of the text size.
							cornerRadius: Math.min(
								100,
								Math.round((look.box.radius / 0.7) * 100),
							),
						},
					}
				: {}),
			...(look.outline ? { outline: look.outline } : {}),
			...(look.shadows ? { shadows: look.shadows } : {}),
			...(look.gradient ? { gradient: look.gradient } : {}),
		},
	};
}

export const libraryTextPresets = (canvasHeight: number) =>
	visualsOf("text-style").map((item) => libraryTextPreset(item, canvasHeight));
