import { applyAlignedStroke } from "../stroke";
import type { GraphicDefinition } from "../types";
import { rectangleGraphicDefinition } from "./rectangle";
import type { GraphicStrokeAlign } from "./shared";

export const arrowGraphicDefinition: GraphicDefinition = {
	id: "arrow",
	name: "Arrow",
	keywords: ["arrow", "direction", "pointer"],
	params: [
		...rectangleGraphicDefinition.params.filter(
			(param) => param.key !== "cornerRadius",
		),
		{
			key: "direction",
			label: "Direction",
			type: "select",
			default: "right",
			options: ["right", "left", "up", "down"].map((value) => ({
				value,
				label: value,
			})),
		},
		{
			key: "headLength",
			label: "Head length",
			type: "number",
			default: 45,
			min: 10,
			max: 90,
			step: 1,
		},
		{
			key: "shaftWidth",
			label: "Shaft width",
			type: "number",
			default: 35,
			min: 5,
			max: 90,
			step: 1,
		},
	],
	render({ ctx, params, width, height }) {
		ctx.clearRect(0, 0, width, height);
		const strokeWidth = Math.max(0, Number(params.strokeWidth ?? 0));
		const strokeAlign = (params.strokeAlign ?? "center") as GraphicStrokeAlign;
		const inset = strokeAlign === "center" ? strokeWidth / 2 : 0;
		const head =
			Math.max(10, Math.min(90, Number(params.headLength ?? 45))) / 100;
		const shaft =
			Math.max(5, Math.min(90, Number(params.shaftWidth ?? 35))) / 200;
		const points = [
			[0, 0.5 - shaft],
			[1 - head, 0.5 - shaft],
			[1 - head, 0],
			[1, 0.5],
			[1 - head, 1],
			[1 - head, 0.5 + shaft],
			[0, 0.5 + shaft],
		];
		const path = new Path2D();
		points.forEach(([x, y], index) => {
			const [px, py] =
				params.direction === "left"
					? [1 - x, y]
					: params.direction === "up"
						? [y, 1 - x]
						: params.direction === "down"
							? [y, x]
							: [x, y];
			const dx = inset + px * Math.max(1, width - 2 * inset);
			const dy = inset + py * Math.max(1, height - 2 * inset);
			if (index === 0) path.moveTo(dx, dy);
			else path.lineTo(dx, dy);
		});
		path.closePath();
		ctx.fillStyle = String(params.fill ?? "#ffffff");
		ctx.fill(path);
		if (strokeWidth > 0)
			applyAlignedStroke({
				ctx,
				path,
				strokeWidth,
				strokeAlign,
				strokeColor: String(params.stroke ?? "#000000"),
			});
	},
};
