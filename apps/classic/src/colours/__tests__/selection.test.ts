import { expect, test } from "bun:test";
import { buildColourUpdates } from "../selection";
import type {
	GraphicElement,
	TextElement,
	SceneTracks,
} from "@/timeline/types";
import type { MediaTime } from "@/wasm";
const zero = 0 as MediaTime;
const base = {
	startTime: zero,
	duration: 150 as MediaTime,
	trimStart: zero,
	trimEnd: zero,
	transform: { scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 },
	opacity: 1,
};
const shape: GraphicElement = {
	...base,
	id: "shape",
	name: "Shape",
	type: "graphic",
	definitionId: "rectangle",
	params: {
		fill: "#ffffff",
		stroke: "#000000",
		strokeWidth: 8,
		cornerRadius: 12,
	},
};
const text: TextElement = {
	...base,
	id: "text",
	name: "Text",
	type: "text",
	content: "Hello",
	color: "#ffffff",
	background: { enabled: false, color: "#000000" },
	fontSize: 40,
	fontFamily: "Arial",
	textAlign: "left",
	fontWeight: "normal",
	fontStyle: "normal",
	textDecoration: "none",
};
const tracks: SceneTracks = {
	main: {
		id: "main",
		name: "Main",
		type: "video",
		elements: [],
		hidden: false,
		muted: false,
	},
	audio: [],
	overlay: [
		{
			id: "graphics",
			name: "Graphics",
			type: "graphic",
			hidden: false,
			elements: [shape, { ...shape, id: "untouched" }],
		},
		{
			id: "texts",
			name: "Text",
			type: "text",
			hidden: false,
			elements: [text],
		},
	],
};
const selected = [
	{ trackId: "graphics", elementId: "shape" },
	{ trackId: "texts", elementId: "text" },
];
test("fill targets only selected graphics/text, preserving style and input state", () => {
	const before = JSON.stringify(tracks);
	const result = buildColourUpdates({
		tracks,
		selected: [...selected, selected[0]],
		target: "fill",
		colour: "#ff0000",
	});
	expect(result.updates).toEqual([
		{ ...selected[0], patch: { params: { ...shape.params, fill: "#ff0000" } } },
		{ ...selected[1], patch: { color: "#ff0000" } },
	]);
	expect(result.skipped).toBe(0);
	expect(JSON.stringify(tracks)).toBe(before);
});
test("stroke preserves fill/width; text, stale refs and animated colour are skipped", () => {
	const result = buildColourUpdates({
		tracks,
		selected: [...selected, { trackId: "missing", elementId: "shape" }],
		target: "stroke",
		colour: "#ff0000",
	});
	expect(result.updates).toEqual([
		{
			...selected[0],
			patch: { params: { ...shape.params, stroke: "#ff0000" } },
		},
	]);
	expect(result.skipped).toBe(2);
	const animated = structuredClone(tracks);
	const element = animated.overlay[0].elements[0];
	element.animations = {
		bindings: {
			"params.fill": {
				path: "params.fill",
				kind: "color",
				colorSpace: "srgb-linear",
				components: [],
			},
		},
		channels: {},
	};
	const skipped = buildColourUpdates({
		tracks: animated,
		selected: [selected[0]],
		target: "fill",
		colour: "#ff0000",
	});
	expect(skipped).toEqual({ updates: [], skipped: 1 });
});
test("empty selection, no-op colours and malformed colours cannot change items", () => {
	expect(
		buildColourUpdates({
			tracks,
			selected: [],
			target: "fill",
			colour: "#ff0000",
		}).updates,
	).toEqual([]);
	expect(
		buildColourUpdates({ tracks, selected, target: "fill", colour: "#ffffff" })
			.updates,
	).toEqual([]);
	expect(() =>
		buildColourUpdates({
			tracks,
			selected,
			target: "fill",
			colour: "url(bad)",
		}),
	).toThrow("Invalid colour");
});
