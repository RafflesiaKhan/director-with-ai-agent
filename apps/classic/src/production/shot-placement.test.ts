import { expect, test } from "bun:test";
import type { Shot, StoryScene } from "./contract";
import { placementReadiness, shotLook, shotSpans } from "./shot-placement";

const shot = (
	n: number,
	first: number,
	last: number,
	extra: Partial<Shot> = {},
): Shot => ({
	id: `shot-${n}`,
	kind: "new-image",
	firstWord: first,
	lastWord: last,
	text: "x",
	visual: "v",
	image: { assetId: `a${n}`, historyId: "h", model: "m" },
	...extra,
});
const words = Array.from({ length: 6 }, (_, i) => ({
	word: `w${i}`,
	start: 0.2 + i * 1,
	end: 0.2 + i * 1 + 0.8,
}));

test("the first shot covers the scene's lead-in, others start on their first word, the last runs to the scene's end", () => {
	expect(
		shotSpans({
			shots: [shot(1, 0, 1), shot(2, 2, 3), shot(3, 4, 5)],
			words,
			audioStart: 10,
			sceneStart: 9.5,
			sceneEnd: 16.5,
		}),
	).toEqual([
		{ shotId: "shot-1", start: 9.5, end: 12.2 },
		{ shotId: "shot-2", start: 12.2, end: 14.2 },
		{ shotId: "shot-3", start: 14.2, end: 16.5 },
	]);
});

test("a scene is ready only when approved, timed, pictured and not yet placed", () => {
	const scene = (extra: Partial<StoryScene>) =>
		({
			shotsApproved: true,
			shots: [
				shot(1, 0, 2),
				shot(2, 3, 5, {
					kind: "crop",
					image: undefined,
					sourceShotId: "shot-1",
				}),
			],
			voiceover: { words },
			elementId: "clip",
			...extra,
		}) as unknown as StoryScene;
	expect(placementReadiness(scene({}))).toEqual({ ready: true });
	expect(placementReadiness(scene({ shotsApproved: false })).reason).toContain(
		"Approve",
	);
	expect(placementReadiness(scene({ voiceover: undefined })).reason).toContain(
		"word timings",
	);
	expect(
		placementReadiness(scene({ shots: [shot(1, 0, 5, { image: undefined })] }))
			.reason,
	).toContain("images");
	expect(
		placementReadiness(
			scene({ shots: [shot(1, 0, 5, { elementId: "placed" })] }),
		).reason,
	).toContain("already placed");
	// A shot whose clip was deleted from the timeline can be placed again.
	expect(
		placementReadiness(
			scene({ shots: [shot(1, 0, 5, { elementId: "deleted" })] }),
			new Set(["other-clip"]),
		),
	).toEqual({ ready: true });
});

test("the style's motion and cut become keyframes inside each shot", () => {
	expect(
		shotLook({
			motion: "slow-zoom",
			cut: "hard",
			seconds: 4,
			canvasWidth: 1920,
		}),
	).toEqual([
		{ path: "transform.scaleX", time: 0, value: 1 },
		{ path: "transform.scaleX", time: 4, value: 1.08 },
		{ path: "transform.scaleY", time: 0, value: 1 },
		{ path: "transform.scaleY", time: 4, value: 1.08 },
	]);
	expect(
		shotLook({ motion: "none", cut: "soft", seconds: 4, canvasWidth: 1920 }),
	).toEqual([
		{ path: "opacity", time: 0, value: 0 },
		{ path: "opacity", time: 0.3, value: 1 },
	]);
	expect(
		shotLook({ motion: "pan", cut: "dip", seconds: 4, canvasWidth: 1000 }).map(
			(k) => [k.path, k.time, k.value],
		),
	).toEqual([
		["transform.positionX", 0, 30],
		["transform.positionX", 4, -30],
		["transform.scaleX", 0, 1.1],
		["transform.scaleX", 4, 1.1],
		["transform.scaleY", 0, 1.1],
		["transform.scaleY", 4, 1.1],
		["opacity", 0, 0],
		["opacity", 0.25, 1],
		["opacity", 3.75, 1],
		["opacity", 4, 0],
	]);
	expect(
		shotLook({ motion: "none", cut: "hard", seconds: 4, canvasWidth: 1920 }),
	).toEqual([]);
});

test("placed shots remember their timeline clip", async () => {
	const { withPlacedShots } = await import("./shot-placement");
	const production = {
		activeVersion: 1,
		drafts: [
			{
				version: 1,
				narration: [],
				scenes: [
					{
						id: "s1",
						narrationSegmentIds: [],
						shots: [shot(1, 0, 2), shot(2, 3, 5)],
					},
				],
			},
		],
	} as never;
	const next = withPlacedShots(production, 1, [
		{ sceneId: "s1", shotId: "shot-2", elementId: "clip-2" },
	]);
	expect(
		next.drafts[0].scenes[0].shots?.map((item) => item.elementId ?? null),
	).toEqual([null, "clip-2"]);
});
