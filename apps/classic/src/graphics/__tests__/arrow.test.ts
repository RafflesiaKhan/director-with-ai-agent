import { expect, test } from "bun:test";
import { createCanvas, Path2D } from "@napi-rs/canvas";
import { arrowGraphicDefinition } from "../definitions/arrow";

test("arrows render all directions with editable head and shaft parameters", () => {
	const previous = globalThis.Path2D;
	globalThis.Path2D = Path2D as unknown as typeof globalThis.Path2D;
	try {
		for (const direction of ["right", "left", "up", "down"]) {
			const canvas = createCanvas(100, 100);
			const ctx = canvas.getContext("2d");
			arrowGraphicDefinition.render({
				ctx: ctx as unknown as CanvasRenderingContext2D,
				width: 100,
				height: 100,
				params: { fill: "#ff0000", direction, headLength: 45, shaftWidth: 35 },
			});
			const pixel = (x: number, y: number) => [
				...ctx.getImageData(x, y, 1, 1).data,
			];
			expect(pixel(50, 50)).toEqual([255, 0, 0, 255]);
			expect(pixel(2, 2)[3]).toBe(0);
			const head =
				direction === "right"
					? [60, 15]
					: direction === "left"
						? [40, 15]
						: direction === "up"
							? [15, 40]
							: [15, 60];
			const tail =
				direction === "right"
					? [10, 15]
					: direction === "left"
						? [90, 15]
						: direction === "up"
							? [15, 90]
							: [15, 10];
			expect(pixel(head[0], head[1])[3]).toBe(255);
			expect(pixel(tail[0], tail[1])[3]).toBe(0);
		}
	} finally {
		globalThis.Path2D = previous;
	}
});
