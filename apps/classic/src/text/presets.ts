import { DEFAULTS } from "@/timeline/defaults";
import type { TextElement } from "@/timeline/types";

export type TextStyle = Partial<Omit<TextElement, "type" | "id">>;

export interface TextPreset {
	id: string;
	name: string;
	/** Short sample shown on the tile. */
	sample: string;
	style: TextStyle;
	/** Position as a fraction of the canvas size from its centre (default: centre). */
	position?: { x: number; y: number };
}

const background = (
	patch: Partial<TextElement["background"]>,
): TextElement["background"] => ({
	...DEFAULTS.text.background,
	...patch,
});

/**
 * Ready-made text styles; fonts are free Google Fonts already used by the editor.
 * Font size is relative to the canvas: 1 unit is 1/90 of its height (minimum 5).
 */
export const TEXT_PRESETS: TextPreset[] = [
	{
		id: "heading",
		name: "Heading",
		sample: "Heading",
		style: {
			content: "Add a heading",
			fontFamily: "Montserrat",
			fontWeight: "bold",
			fontSize: 8,
		},
	},
	{
		id: "subheading",
		name: "Subheading",
		sample: "Subheading",
		style: {
			content: "Add a subheading",
			fontFamily: "Montserrat",
			fontWeight: "bold",
			fontSize: 6,
		},
	},
	{
		id: "body",
		name: "Body text",
		sample: "Body text",
		style: {
			content: "Add a little bit of body text",
			fontFamily: "Inter",
			fontSize: 5,
		},
	},
	{
		id: "bold-title",
		name: "Bold title",
		sample: "BOLD TITLE",
		style: {
			content: "BOLD TITLE",
			fontFamily: "Bebas Neue",
			fontSize: 11,
			letterSpacing: 2,
		},
	},
	{
		id: "caption-box",
		name: "Caption box",
		sample: "Caption",
		style: {
			content: "Caption in a box",
			fontFamily: "Inter",
			fontWeight: "bold",
			fontSize: 5,
			background: background({
				enabled: true,
				color: "#000000",
				cornerRadius: 12,
			}),
		},
	},
	{
		id: "highlight",
		name: "Highlight",
		sample: "Highlight",
		style: {
			content: "Highlighted words",
			fontFamily: "Poppins",
			fontWeight: "bold",
			fontSize: 6,
			color: "#111111",
			background: background({
				enabled: true,
				color: "#facc15",
				cornerRadius: 6,
			}),
		},
	},
	{
		id: "elegant",
		name: "Elegant",
		sample: "Elegant",
		style: {
			content: "Elegant title",
			fontFamily: "Playfair Display",
			fontStyle: "italic",
			fontSize: 8,
		},
	},
	{
		id: "handwritten",
		name: "Handwritten",
		sample: "Handwritten",
		style: {
			content: "A handwritten note",
			fontFamily: "Caveat",
			fontSize: 9,
		},
	},
	{
		id: "playful",
		name: "Playful",
		sample: "Playful",
		style: {
			content: "Playful!",
			fontFamily: "Lobster",
			fontSize: 9,
			color: "#f472b6",
		},
	},
	{
		id: "lower-third",
		name: "Lower third",
		sample: "Name · Role",
		style: {
			content: "Your Name · Role",
			fontFamily: "Poppins",
			fontWeight: "bold",
			fontSize: 5,
			textAlign: "left",
			background: background({
				enabled: true,
				color: "#2563eb",
				cornerRadius: 4,
			}),
		},
		position: { x: -0.25, y: 0.33 },
	},
];

export function textPresetElement({
	preset,
	canvasSize,
}: {
	preset: TextPreset;
	canvasSize: { width: number; height: number };
}): TextStyle {
	const base = DEFAULTS.text.element.transform;
	return {
		...preset.style,
		name: preset.name,
		...(preset.position && {
			transform: {
				...base,
				position: {
					x: Math.round(preset.position.x * canvasSize.width),
					y: Math.round(preset.position.y * canvasSize.height),
				},
			},
		}),
	};
}
