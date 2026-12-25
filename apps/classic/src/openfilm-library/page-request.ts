import { z } from "zod";
import type { LibraryPage } from "./types";

export const PAGE_TEXT_MAX = 200;
/** Overlays go on for as long as asked; the other pages have a length of their own. */
export const OVERLAY_SECONDS = [4, 8, 15] as const;

export const pageRequestSchema = z
	.object({
		id: z.string().min(1).max(100),
		/** New words by the page's own selector; words left out stay as they are. */
		texts: z.record(z.string().max(60), z.string().trim().max(PAGE_TEXT_MAX)),
		colors: z.record(z.string().max(40), z.string().regex(/^#[0-9a-f]{6}$/i)),
		seconds: z.number().min(0.2).max(30),
		width: z.number().int().min(64).max(4096),
		height: z.number().int().min(64).max(4096),
	})
	.strict();
export type PageRequest = z.infer<typeof pageRequestSchema>;

const MAX_SIDE = 1920;
const even = (value: number) => Math.max(64, Math.round(value / 2) * 2);

/**
 * How large to render a page and how to place it on the canvas. Pages that fill the frame take
 * its shape; the others keep their own shape and fill their share of the frame's height.
 */
export function pageLayout(
	page: Pick<LibraryPage, "size">,
	canvas: { width: number; height: number },
) {
	const shrink = Math.min(1, MAX_SIDE / Math.max(canvas.width, canvas.height));
	if (!page.size)
		return {
			width: even(canvas.width * shrink),
			height: even(canvas.height * shrink),
			scale: 1,
		};
	const { width, height, fit } = page.size;
	const shown = Math.min(
		fit * canvas.height,
		(0.9 * canvas.width * height) / width,
	);
	const contained = Math.min(canvas.height, (canvas.width * height) / width);
	const factor = (shown * shrink) / height;
	return {
		width: even(width * factor),
		height: even(height * factor),
		scale: Number((shown / contained).toFixed(4)),
	};
}
