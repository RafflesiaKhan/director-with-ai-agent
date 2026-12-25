import { expect, test } from "bun:test";
import { visualsOf } from "@/openfilm-library/catalogue";
import { gradeColor, resolveGrade } from "./color-grade";
import {
	colorFilterEffectDefinition,
	findGrade,
} from "./definitions/color-filter";

const gradeOf = (id: string) => {
	const grade = findGrade(id);
	if (!grade) throw new Error(id);
	return grade;
};
const color = [0.8, 0.4, 0.2];

test("strength 0 leaves every colour alone and is not run at all", () => {
	for (const { id, grade } of visualsOf("filter")) {
		const same = gradeColor(resolveGrade(grade, 0), color);
		for (const [i, value] of same.entries())
			expect(value).toBeCloseTo(color[i], 4);
		expect(
			colorFilterEffectDefinition.grade?.({ filter: id, strength: 0 }),
		).toBeNull();
	}
});

test("black and white filters leave no colour behind", () => {
	for (const id of ["filter/bw", "filter/bw-soft", "filter/red-filter"]) {
		const [r, g, b] = gradeColor(resolveGrade(gradeOf(id), 1), color);
		expect(r).toBeCloseTo(g, 2);
		expect(g).toBeCloseTo(b, 2);
	}
});

test("every filter changes the picture and stays inside the colour range", () => {
	for (const { grade } of visualsOf("filter")) {
		const result = gradeColor(resolveGrade(grade, 1), color);
		expect(result.some((v, i) => Math.abs(v - color[i]) > 0.005)).toBe(true);
		for (const value of result) {
			expect(value).toBeGreaterThanOrEqual(0);
			expect(value).toBeLessThanOrEqual(1);
		}
	}
});

test("the key changes with the filter and its strength, so a frame is redrawn", () => {
	const key = (filter: string, strength: number) =>
		colorFilterEffectDefinition.grade?.({ filter, strength })?.key;
	expect(key("filter/bw", 50)).not.toBe(key("filter/bw", 60));
	expect(key("filter/bw", 50)).not.toBe(key("filter/sepia", 50));
});
