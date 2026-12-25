import { describe, expect, test } from "bun:test";
import { planSceneFit, type SceneToFit } from "./scene-fit";

const scene = (
	n: number,
	start: number,
	duration: number,
	speechEnd?: number,
): SceneToFit => ({
	name: `Scene ${n}`,
	clip: { id: `s${n}`, trackId: "main", start, duration },
	...(speechEnd === undefined
		? {}
		: {
				voice: {
					id: `v${n}`,
					trackId: "audio",
					start,
					duration: speechEnd + 0.2,
					speechEnd,
				},
			}),
});

describe("planSceneFit", () => {
	test("shortens scenes to their speech and pulls later scenes in", () => {
		const plan = planSceneFit({
			scenes: [scene(1, 0, 15, 10.5), scene(2, 15, 15, 12)],
			others: [],
		});
		expect(plan.resizes).toEqual([
			{ id: "s1", trackId: "main", duration: 10.9 },
			{ id: "s2", trackId: "main", duration: 12.4 },
		]);
		expect(plan.moves).toEqual([
			{ id: "s2", trackId: "main", start: 10.9 },
			{ id: "v2", trackId: "audio", start: 10.9 },
		]);
		expect(plan.shift).toBeCloseTo(-6.7);
	});

	test("lengthens scenes whose speech runs past them", () => {
		const plan = planSceneFit({
			scenes: [scene(1, 0, 15, 17.6), scene(2, 15, 15, 14.6)],
			others: [],
		});
		expect(plan.resizes[0].duration).toBe(18);
		expect(plan.moves[0]).toEqual({ id: "s2", trackId: "main", start: 18 });
	});

	test("keeps gaps and moves silent scenes without resizing them", () => {
		const plan = planSceneFit({
			scenes: [scene(1, 0, 10, 5), scene(2, 12, 4), scene(3, 16, 10, 9.6)],
			others: [],
		});
		expect(plan.moves).toEqual([
			{ id: "s2", trackId: "main", start: 7.4 },
			{ id: "s3", trackId: "main", start: 11.4 },
			{ id: "v3", trackId: "audio", start: 11.4 },
		]);
		expect(plan.resizes.map((item) => item.id)).toEqual(["s1"]);
	});

	test("never cuts speech short when the clip is shorter than the words say", () => {
		const fit = scene(1, 0, 15, 20);
		if (fit.voice) fit.voice.duration = 12;
		expect(
			planSceneFit({ scenes: [fit], others: [] }).resizes[0].duration,
		).toBe(12.4);
	});

	test("refuses when captions or other clips overlap the scenes", () => {
		expect(() =>
			planSceneFit({
				scenes: [scene(1, 0, 15, 10)],
				others: [{ name: "Hello there", start: 3, duration: 2 }],
			}),
		).toThrow("“Hello there”");
		expect(
			planSceneFit({
				scenes: [scene(1, 5, 15, 10)],
				others: [{ name: "Intro", start: 0, duration: 5 }],
			}).resizes,
		).toHaveLength(1);
	});

	test("refuses when nothing needs fitting or nothing is voiced", () => {
		expect(() =>
			planSceneFit({ scenes: [scene(1, 0, 10.4, 10)], others: [] }),
		).toThrow("already fits");
		expect(() =>
			planSceneFit({ scenes: [scene(1, 0, 10)], others: [] }),
		).toThrow("No scene has");
	});
});
