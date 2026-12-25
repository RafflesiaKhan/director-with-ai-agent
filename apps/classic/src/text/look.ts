import type { TextCanvasContext } from "./layout";

export interface TextShadow {
	/** Offsets and blur are shares of the text size, so they follow it. */
	x: number;
	y: number;
	blur: number;
	color: string;
}
export interface TextGradient {
	/** Degrees, as CSS counts them: 180 runs downwards, 90 to the right. */
	angle: number;
	stops: { at: number; color: string }[];
}

/** Far enough off the canvas that only the shadow lands on it. */
const AWAY = 20_000;

/** Draws `glyphs` as each shadow, the first one on top as in CSS. */
export function drawTextShadows({
	ctx,
	shadows,
	fontSize,
	glyphs,
}: {
	ctx: TextCanvasContext;
	shadows: TextShadow[];
	fontSize: number;
	glyphs: (color: string) => void;
}) {
	for (const { x, y, blur, color } of [...shadows].reverse()) {
		ctx.save();
		ctx.translate(x * fontSize, y * fontSize);
		if (blur > 0) {
			// Canvas shadows ignore the current scale and rotation, so both are applied here.
			const { a, b, c, d, e, f } = ctx.getTransform();
			ctx.setTransform(a, b, c, d, e - AWAY, f);
			ctx.shadowOffsetX = AWAY;
			ctx.shadowBlur = blur * fontSize * Math.sqrt(Math.abs(a * d - b * c));
			ctx.shadowColor = color;
			glyphs("#000000");
		} else glyphs(color);
		ctx.restore();
	}
}

/** The gradient across a box, along the same line CSS draws it. */
export function textGradientFill({
	ctx,
	gradient,
	box,
}: {
	ctx: TextCanvasContext;
	gradient: TextGradient;
	box: { left: number; top: number; width: number; height: number };
}): CanvasGradient {
	const angle = (gradient.angle * Math.PI) / 180;
	const x = Math.sin(angle);
	const y = -Math.cos(angle);
	const half = (Math.abs(box.width * x) + Math.abs(box.height * y)) / 2;
	const centerX = box.left + box.width / 2;
	const centerY = box.top + box.height / 2;
	const fill = ctx.createLinearGradient(
		centerX - x * half,
		centerY - y * half,
		centerX + x * half,
		centerY + y * half,
	);
	for (const { at, color } of gradient.stops) fill.addColorStop(at, color);
	return fill;
}
