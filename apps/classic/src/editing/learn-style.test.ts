import { describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	frameDifferences,
	learnFromReference,
	providerJudge,
} from "./learn-style-server";
import {
	type Judgement,
	learnStyle,
	MOTION_FPS,
	type MeasuredNumbers,
	measureReference,
} from "./learn-style";

const numbers = (fields: Partial<MeasuredNumbers>): MeasuredNumbers => ({
	seconds: 240,
	hardCuts: 120,
	softChanges: 10,
	changesPer10s: 5,
	shotMedian: 1.65,
	shotP25: 1.18,
	shotP75: 2.19,
	shotP90: 3.02,
	movingShare: 0.03,
	...fields,
});
const judgement = (fields: Partial<Judgement> = {}): Judgement => ({
	captions: "karaoke",
	motion: "pan",
	shotMix: { newImages: 61, variants: 20, crops: 20, cards: 0 },
	look: "Flat cartoon",
	notes: "Yellow words",
	...fields,
});

describe("measureReference", () => {
	const seconds = 60;
	const frames = seconds * MOTION_FPS;
	test("hard cuts make the shots; small steps away from cuts are motion", () => {
		const steps = Array.from({ length: frames - 1 }, (_, i) =>
			i < frames / 2 ? 1 : 0,
		);
		const result = measureReference({
			seconds,
			hardCuts: [10, 20, 30, 40, 50],
			steps,
			seconds1: Array(frames - MOTION_FPS).fill(0),
		});
		expect(result).toMatchObject({
			hardCuts: 5,
			softChanges: 0,
			changesPer10s: 0.83,
			shotMedian: 10,
		});
		expect(result.movingShare).toBeCloseTo(0.5, 1);
	});
	test("dissolves count as changes when there are more of them than hard cuts", () => {
		const seconds1 = Array(frames - MOTION_FPS).fill(0);
		for (const t of [15, 30, 45]) seconds1[t * MOTION_FPS] = 40;
		const result = measureReference({
			seconds,
			hardCuts: [],
			steps: Array(frames - 1).fill(0),
			seconds1,
		});
		expect(result.softChanges).toBe(3);
		expect(result.shotMedian).toBe(15);
		// One dissolve next to a hard cut is the cut, not a second change.
		expect(
			measureReference({
				seconds,
				hardCuts: [15.4],
				steps: Array(frames - 1).fill(0),
				seconds1: seconds1.map((value, i) =>
					i === 15 * MOTION_FPS ? value : 0,
				),
			}).softChanges,
		).toBe(0);
	});
	test("frameDifferences compares neighbours and frames a second apart", () => {
		const size = 64 * 36;
		const raw = Buffer.concat(
			Array.from({ length: MOTION_FPS + 2 }, (_, i) =>
				Buffer.alloc(size, i * 2),
			),
		);
		const { steps, seconds1 } = frameDifferences(raw);
		expect(steps).toHaveLength(MOTION_FPS + 1);
		expect(steps[0]).toBe(2);
		expect(seconds1).toEqual([2 * MOTION_FPS, 2 * MOTION_FPS]);
	});
});

describe("learnStyle", () => {
	test("a fast still reference: measured pace, hard cuts, no motion, judged captions", () => {
		const learned = learnStyle(numbers({}), judgement({ captions: "none" }));
		expect(learned.pacing).toMatchObject({
			preset: "custom",
			shotSeconds: { min: 1.2, max: 2.2 },
			shotMotion: "none",
			cut: "hard",
			captions: "none",
			shotMix: { newImages: 60, variants: 20, crops: 20, cards: 0 },
		});
		expect(learned.editing).toMatchObject({
			preset: "custom",
			captions: "none",
			sceneTransition: "hard",
			stillLimitSeconds: 3.5,
		});
		expect(learned.editing.kinds).not.toContain("captions");
		expect(learned.nearest).toEqual({
			pacing: "fast-cut",
			editing: "fast-short",
		});
		expect(learned.marks).toMatchObject({
			"pacing.shotSeconds": "measured",
			"pacing.shotMotion": "measured",
			"pacing.captions": "judged",
			"pacing.shotMix": "judged",
			"editing.stillLimitSeconds": "measured",
			"editing.soundsPer10s": "guessed",
		});
	});
	test("some motion takes the judged kind; constant motion is a loop", () => {
		const some = learnStyle(
			numbers({ shotMedian: 2.9, movingShare: 0.21 }),
			judgement(),
		);
		expect(some.pacing.shotMotion).toBe("pan");
		expect(some.marks["pacing.shotMotion"]).toBe("judged");
		expect(some.marks["editing.stillLimitSeconds"]).toBe("guessed");
		expect(some.editing.captions).toBe("karaoke");
		expect(some.editing.kinds[0]).toBe("captions");
		const constant = learnStyle(
			numbers({
				shotMedian: 31.75,
				movingShare: 0.4,
				hardCuts: 3,
				softChanges: 8,
			}),
			judgement({ captions: "sentence", motion: "slow-zoom" }),
		);
		expect(constant.pacing).toMatchObject({ shotMotion: "loop", cut: "soft" });
		expect(constant.editing.sceneTransition).toBe("dip");
		expect(constant.nearest.editing).toBe("calm-short");
	});
	test("slam captions are the Editor's, so the Director's pacing captions stay off", () => {
		const learned = learnStyle(numbers({}), judgement({ captions: "slam" }));
		expect(learned.pacing.captions).toBe("none");
		expect(learned.editing.captions).toBe("slam");
	});
	test("without a judgement, captions and shot mix are guessed from the nearest starter", () => {
		const learned = learnStyle(
			numbers({ shotMedian: 2.9, movingShare: 0.2 }),
			null,
		);
		expect(learned.pacing.captions).toBe("karaoke");
		expect(learned.pacing.shotMotion).toBe("slow-zoom");
		expect(learned.marks["pacing.captions"]).toBe("guessed");
		expect(learned.marks["pacing.shotMix"]).toBe("guessed");
		expect(learned.marks["pacing.shotMotion"]).toBe("measured");
	});
});

describe("learnFromReference", () => {
	test("measures a file, judges its sheet, and keeps going when the judge fails", async () => {
		const root = await mkdtemp(join(tmpdir(), "learn-"));
		const sheet = join(root, "sheet.jpg");
		await writeFile(sheet, "jpg");
		const calls: string[][] = [];
		const runCli = async (args: string[]) => {
			calls.push(args);
			return args[1] === "cuts"
				? {
						code: 0,
						stdout: JSON.stringify({ end: 60, cuts: [{ t: 20 }, { t: 40 }] }),
						stderr: "",
					}
				: { code: 0, stdout: JSON.stringify({ sheets: [sheet] }), stderr: "" };
		};
		const frames = 60 * MOTION_FPS;
		const greyFrames = async () => Buffer.alloc(frames * 64 * 36);
		const deps = {
			root,
			runYtDlp: async () => ({ code: 1, stdout: "", stderr: "" }),
			runCli,
			greyFrames,
			signal: new AbortController().signal,
		};
		const file = { name: "ref.mp4", bytes: Buffer.from("video") };
		const judged = await learnFromReference(
			{ file },
			{ ...deps, judge: async () => ({ judgement: judgement() }) },
		);
		expect(judged.numbers).toMatchObject({
			seconds: 60,
			hardCuts: 2,
			shotMedian: 20,
		});
		expect(judged.source).toEqual({ title: "ref.mp4", fileName: "ref.mp4" });
		expect(judged.editing.captions).toBe("karaoke");
		expect(calls[0]).toEqual(
			expect.arrayContaining(["measure", "cuts", "--end", "240"]),
		);
		expect(calls[1]).toEqual(
			expect.arrayContaining(["frames", "--every", "5"]),
		);
		const failed = await learnFromReference(
			{ file },
			{
				...deps,
				judge: async () => {
					throw new Error("OpenAI could not answer (HTTP 500).");
				},
			},
		);
		expect(failed.judgeError).toBe("OpenAI could not answer (HTTP 500).");
		expect(failed.marks["pacing.captions"]).toBe("guessed");
	});
});

describe("providerJudge", () => {
	test("reads OpenAI's structured reply and Anthropic's text reply", async () => {
		const answer = JSON.stringify(judgement());
		const openai = providerJudge("openai", "gpt", async (body) => {
			expect((body.text as { format: { strict: boolean } }).format.strict).toBe(
				true,
			);
			return {
				output: [
					{ type: "message", content: [{ type: "output_text", text: answer }] },
				],
				usage: { input_tokens: 1800 },
			};
		});
		const signal = new AbortController().signal;
		expect(
			(await openai(Buffer.from("x"), 240, signal)).judgement.captions,
		).toBe("karaoke");
		const anthropic = providerJudge("anthropic", "claude", async () => ({
			content: [{ type: "text", text: `Here it is:\n${answer}` }],
		}));
		expect(
			(await anthropic(Buffer.from("x"), 240, signal)).usage,
		).toBeUndefined();
		const broken = providerJudge("anthropic", "claude", async () => ({
			content: [{ type: "text", text: "no json" }],
		}));
		await expect(broken(Buffer.from("x"), 240, signal)).rejects.toThrow(
			"could not be read",
		);
	});
});
