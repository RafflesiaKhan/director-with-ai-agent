import { expect, test } from "bun:test";
import type { SceneTracks } from "@/timeline";
import type { MediaTime } from "@/wasm";

import { overlayTarget, separateSpans } from "../overlay-target";
import { pageLayout, pageRequestSchema } from "../page-request";

const span = (start: number, duration: number) => ({
	startTime: start as MediaTime,
	duration: duration as MediaTime,
});
const overlay = (...list: [string, string, ...ReturnType<typeof span>[]][]) =>
	({
		overlay: list.map(([id, type, ...elements]) => ({ id, type, elements })),
	}) as unknown as Pick<SceneTracks, "overlay">;

test("an overlay goes above every picture and under the words", () => {
	expect(overlayTarget(overlay(), [span(0, 5)])).toEqual({ newTrackIndex: 0 });
	expect(
		overlayTarget(overlay(["words", "text"], ["shape", "graphic"]), [
			span(0, 5),
		]),
	).toEqual({ newTrackIndex: 1 });
	const busy = overlay(
		["words", "text"],
		["top", "video", span(10, 5)],
		["low", "video"],
	);
	expect(overlayTarget(busy, [span(0, 5)])).toEqual({ trackId: "top" });
	// The lower track is free, but there the top one would hide it.
	expect(overlayTarget(busy, [span(12, 5)])).toEqual({ newTrackIndex: 1 });
});

test("clips that would lie over each other are placed once", () => {
	expect(
		separateSpans([span(9, 5), span(0, 5), span(3, 5)]).map((s) => s.startTime),
	).toEqual([0, 9] as MediaTime[]);
});

test("a page is made at the size it is shown", () => {
	expect(pageLayout({}, { width: 1080, height: 1920 })).toEqual({
		width: 1080,
		height: 1920,
		scale: 1,
	});
	const sticker = { size: { width: 400, height: 400, fit: 0.36 } };
	const wide = pageLayout(sticker, { width: 1920, height: 1080 });
	expect(wide).toEqual({ width: 388, height: 388, scale: 0.36 });
	// A wide title is held to nine tenths of a tall frame.
	const tall = pageLayout(
		{ size: { width: 1600, height: 400, fit: 0.4 } },
		{ width: 1080, height: 1920 },
	);
	expect(tall.width).toBe(972);
	expect(tall.scale).toBe(0.9);
});

test("a request cannot carry anything but words, colours and sizes", () => {
	const request = {
		id: "text/title-stagger",
		texts: { ".t": "Hi" },
		colors: { "--color": "#ff0000" },
		seconds: 3,
		width: 640,
		height: 360,
	};
	expect(pageRequestSchema.safeParse(request).success).toBe(true);
	for (const patch of [
		{ colors: { "--color": "red;background:url(x)" } },
		{ seconds: 500 },
		{ width: 20000 },
		{ html: "<b>" },
	])
		expect(pageRequestSchema.safeParse({ ...request, ...patch }).success).toBe(
			false,
		);
});
