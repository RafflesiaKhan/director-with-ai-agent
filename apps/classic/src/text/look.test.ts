import { expect, test } from "bun:test";
import { drawTextShadows, textGradientFill } from "./look";
import type { TextCanvasContext } from "./layout";

function fakeContext(matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) {
	const log: unknown[] = [];
	const ctx = {
		save() {},
		restore() {},
		translate: (x: number, y: number) => log.push(["translate", x, y]),
		getTransform: () => matrix,
		setTransform: (...values: number[]) => log.push(["set", ...values]),
		createLinearGradient: (...line: number[]) => {
			log.push(["line", ...line.map((value) => Math.round(value) + 0)]);
			return {
				addColorStop: (at: number, color: string) => log.push([at, color]),
			};
		},
	};
	return { ctx: ctx as unknown as TextCanvasContext & typeof ctx, log };
}

test("shadows follow the text size, the first one drawn last so it is on top", () => {
	const { ctx, log } = fakeContext();
	drawTextShadows({
		ctx,
		fontSize: 100,
		shadows: [
			{ x: 0.1, y: 0, blur: 0, color: "red" },
			{ x: 0, y: 0.2, blur: 0, color: "blue" },
		],
		glyphs: (color) => log.push(color),
	});
	expect(log).toEqual([
		["translate", 0, 20],
		"blue",
		["translate", 10, 0],
		"red",
	]);
});

test("a soft shadow grows with the clip's scale", () => {
	const { ctx } = fakeContext({ a: 2, b: 0, c: 0, d: 2, e: 5, f: 6 });
	drawTextShadows({
		ctx,
		fontSize: 100,
		shadows: [{ x: 0, y: 0, blur: 0.15, color: "red" }],
		glyphs: () => {},
	});
	expect((ctx as unknown as { shadowBlur: number }).shadowBlur).toBeCloseTo(30);
});

test("a gradient runs the way CSS runs it", () => {
	const box = { left: -50, top: -10, width: 100, height: 20 };
	const stops = [
		{ at: 0, color: "red" },
		{ at: 1, color: "blue" },
	];
	const right = fakeContext();
	textGradientFill({ ctx: right.ctx, gradient: { angle: 90, stops }, box });
	expect(right.log[0]).toEqual(["line", -50, 0, 50, 0]);
	const down = fakeContext();
	textGradientFill({ ctx: down.ctx, gradient: { angle: 180, stops }, box });
	expect(down.log[0]).toEqual(["line", 0, -10, 0, 10]);
});
