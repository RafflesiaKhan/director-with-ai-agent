import { expect, test } from "bun:test";
import { reviewSceneTiming } from "./scene-timing";

test("timing review compares measured source to live clip duration, including manual resizing", () => {
	expect(reviewSceneTiming(4, 1.52)).toEqual({
		warning: false,
		message:
			"Live scene 4.00s · Measured audio source 1.52s · 2.48s remaining after speech if placed at scene start.",
	});
	expect(reviewSceneTiming(4, 4).warning).toBe(false);
	expect(reviewSceneTiming(4, 4.8)).toMatchObject({ warning: true });
	expect(reviewSceneTiming(4, 4.8).message).toContain(
		"Measured audio 4.80s runs 0.80s past the scene. It is placed in full",
	);
	expect(reviewSceneTiming(5, 4.8)).toMatchObject({ warning: false });
});
test("timing review never substitutes a draft estimate for missing linked clips", () => {
	expect(reviewSceneTiming(undefined, 2)).toEqual({
		warning: true,
		message:
			"The linked scene clip is missing or changed. Timing cannot be reviewed.",
	});
});
test("missing or invalid measurements do not imply that narration fits", () => {
	expect(reviewSceneTiming(4, undefined).message).toContain(
		"No measured audio source available",
	);
	for (const seconds of [0, -1, NaN, Infinity, 601])
		expect(reviewSceneTiming(4, seconds).warning).toBe(true);
	for (const seconds of [0, -1, NaN, Infinity])
		expect(reviewSceneTiming(seconds, 2).warning).toBe(true);
});
