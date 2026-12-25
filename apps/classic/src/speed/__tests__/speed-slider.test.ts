import { expect, test } from "bun:test";
import {
	positionToRate,
	rateToPosition,
	SPEED_SLIDER_MAX,
} from "@/speed/speed-slider";

test("1x sits in the middle, 0.1x at the left end and 5x at the right", () => {
	expect(positionToRate(SPEED_SLIDER_MAX / 2)).toBe(1);
	expect(positionToRate(0)).toBe(0.1);
	expect(positionToRate(SPEED_SLIDER_MAX)).toBe(5);
	expect(rateToPosition(1)).toBe(SPEED_SLIDER_MAX / 2);
	expect(rateToPosition(0.01)).toBe(0);
	expect(rateToPosition(5)).toBe(SPEED_SLIDER_MAX);
});

test("common speeds round trip exactly", () => {
	for (const rate of [0.25, 0.5, 0.75, 1.25, 1.5, 2, 3, 4])
		expect(positionToRate(rateToPosition(rate))).toBe(rate);
});
