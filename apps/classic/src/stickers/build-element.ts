import type { MediaTime } from "@/wasm";
import {
	buildGraphicElement,
	buildStickerElement,
} from "@/timeline/element-utils";
import { resolveStickerIntrinsicSize } from "@/stickers";
import { parseShapeStickerId } from "./providers/shapes";
import type { StickerItem } from "./types";
export async function buildElementFromSticker(
	item: StickerItem,
	startTime: MediaTime,
) {
	const shape =
		item.provider === "shapes"
			? parseShapeStickerId({ stickerId: item.id })
			: null;
	if (shape)
		return buildGraphicElement({
			definitionId: shape.definitionId,
			name: shape.name,
			startTime,
			params: shape.params,
		});
	const size = await resolveStickerIntrinsicSize({ stickerId: item.id });
	return buildStickerElement({
		stickerId: item.id,
		name: item.name,
		startTime,
		intrinsicWidth: size.width,
		intrinsicHeight: size.height,
	});
}
