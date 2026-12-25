import items from "./items.json";

type MotionGraphic = {
	id: string;
	name: string;
	file: string;
	poster: string;
	duration: number;
	width: number;
	height: number;
	keywords: string;
};

// scripts/export-public.sh empties items.json: these files stay private.
export const motionGraphics: MotionGraphic[] = items;
export function getMotionGraphic(stickerId: string) {
	const asset = motionGraphics.find(
		(item) => `motion-graphics:${item.id}` === stickerId,
	);
	return asset;
}
