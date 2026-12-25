import { expect, test } from "bun:test";
import { VOLUME_DB_MIN } from "@/timeline/audio-constants";
import { dbToPercent, percentToDb } from "@/timeline/volume-percent";

test("100% is the clip's own level and halves are about -6 dB", () => {
	expect(percentToDb(100)).toBe(0);
	expect(percentToDb(50)).toBeCloseTo(-6, 0);
	expect(dbToPercent(0)).toBe(100);
	expect(dbToPercent(-20)).toBe(10);
});

test("0% is the quietest level and boosts above 0 dB read as over 100%", () => {
	expect(percentToDb(0)).toBe(VOLUME_DB_MIN);
	expect(dbToPercent(VOLUME_DB_MIN)).toBe(0);
	expect(dbToPercent(6)).toBe(200);
});

test("round trips whole percentages within one step", () => {
	for (const percent of [1, 10, 25, 33, 75, 99]) {
		expect(
			Math.abs(dbToPercent(percentToDb(percent)) - percent),
		).toBeLessThanOrEqual(1);
	}
});
