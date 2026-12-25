import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import type { RunCli } from "@/hyperframes/agent-tools";
import { downloadFromLink, type RunYtDlp } from "@/link-import/yt-dlp";
import {
	type Judgement,
	judgementSchema,
	learnStyle,
	type LearnedStyle,
	MOTION_FPS,
	type MeasuredNumbers,
	measureReference,
} from "./learn-style";

/** Plan 28 measured the first four minutes of each reference; so does E7. */
export const LEARN_SECONDS = 240;
const W = 64;
const H = 36;

export type GreyFrames = (
	path: string,
	seconds: number,
	signal: AbortSignal,
) => Promise<Buffer>;

/** Small grey frames of the reference, for soft changes and motion inside shots. */
export const ffmpegGreyFrames: GreyFrames = (path, seconds, signal) =>
	new Promise((done, fail) => {
		execFile(
			"ffmpeg",
			[
				"-v",
				"error",
				"-t",
				String(seconds),
				"-i",
				path,
				"-vf",
				`fps=${MOTION_FPS},scale=${W}:${H},format=gray`,
				"-f",
				"rawvideo",
				"pipe:1",
			],
			{
				signal,
				encoding: "buffer",
				maxBuffer: 64 * 1024 * 1024,
				timeout: 5 * 60_000,
			},
			(error, stdout) =>
				error
					? fail(
							new Error(
								(error as NodeJS.ErrnoException).code === "ENOENT"
									? "FFmpeg is not installed; install it (brew install ffmpeg) to learn styles."
									: "FFmpeg could not read the reference video.",
							),
						)
					: done(stdout),
		);
	});

export function frameDifferences(raw: Buffer) {
	const size = W * H;
	const frames: Buffer[] = [];
	for (let at = 0; at + size <= raw.length; at += size)
		frames.push(raw.subarray(at, at + size));
	const diff = (a: Buffer, b: Buffer) => {
		let sum = 0;
		for (let i = 0; i < size; i++) sum += Math.abs(a[i] - b[i]);
		return sum / size;
	};
	return {
		steps: frames.slice(1).map((frame, index) => diff(frames[index], frame)),
		seconds1: frames
			.slice(MOTION_FPS)
			.map((frame, index) => diff(frames[index], frame)),
	};
}

export type Judge = (
	sheet: Buffer,
	seconds: number,
	signal: AbortSignal,
) => Promise<{ judgement: Judgement; usage?: Record<string, unknown> }>;

export type LearnSource =
	| { url: string }
	| { file: { name: string; bytes: Buffer } };

export type LearnResult = LearnedStyle & {
	numbers: MeasuredNumbers;
	source: { url?: string; title: string; channel?: string; fileName?: string };
	judgement: Judgement | null;
	judgeError?: string;
	usage?: Record<string, unknown>;
};

const cutsSchema = z.object({
	cuts: z.array(z.object({ t: z.number() })),
});
const framesSchema = z.object({ sheets: z.array(z.string()).min(1) });

/** Get the reference, measure it, judge one contact sheet, and map it all to a style. */
export async function learnFromReference(
	source: LearnSource,
	deps: {
		root: string;
		runYtDlp: RunYtDlp;
		runCli: RunCli;
		greyFrames: GreyFrames;
		judge: Judge | null;
		signal: AbortSignal;
	},
): Promise<LearnResult> {
	const { signal } = deps;
	let path: string;
	let about: LearnResult["source"];
	let duration: number | null;
	if ("url" in source) {
		const download = await downloadFromLink(
			{ url: source.url, fetch: "reference" },
			{ root: deps.root, run: deps.runYtDlp, signal },
		);
		path = download.path;
		duration = download.duration;
		about = {
			url: download.url,
			title: download.title,
			channel: download.channel || undefined,
		};
	} else {
		const key = createHash("sha256")
			.update(source.file.bytes)
			.digest("hex")
			.slice(0, 24);
		const dir = join(deps.root, "learned-styles", key);
		await mkdir(dir, { recursive: true });
		const ext = source.file.name.match(/\.([a-z0-9]{2,5})$/i)?.[1] ?? "mp4";
		path = join(dir, `reference.${ext}`);
		await writeFile(path, source.file.bytes);
		duration = null;
		about = { title: source.file.name, fileName: source.file.name };
	}
	const work = join(deps.root, "learned-styles", "work");
	await mkdir(work, { recursive: true });
	const cuts = await deps.runCli(
		["measure", "cuts", path, "--end", String(LEARN_SECONDS)],
		{ cwd: work, signal, timeout: 5 * 60_000 },
	);
	const parsed = cutsSchema.safeParse(safeJson(cuts.stdout));
	if (cuts.code !== 0 || !parsed.success)
		throw new Error("HyperFrames could not measure the reference's cuts.");
	const end = (safeJson(cuts.stdout) as { end?: number }).end;
	const seconds = Math.min(
		LEARN_SECONDS,
		typeof end === "number" && end > 0 ? end : (duration ?? LEARN_SECONDS),
	);
	const { steps, seconds1 } = frameDifferences(
		await deps.greyFrames(path, seconds, signal),
	);
	const numbers = measureReference({
		seconds,
		hardCuts: parsed.data.cuts.map((cut) => cut.t),
		steps,
		seconds1,
	});

	let judgement: Judgement | null = null;
	let judgeError: string | undefined;
	let usage: Record<string, unknown> | undefined;
	if (deps.judge) {
		const sheetDir = join(
			work,
			createHash("sha1").update(path).digest("hex").slice(0, 12),
		);
		const frames = await deps.runCli(
			[
				"measure",
				"frames",
				path,
				"--every",
				String(Math.max(1, Math.round(seconds / 12))),
				"--end",
				String(seconds),
				"--width",
				"320",
				"-o",
				sheetDir,
			],
			{ cwd: work, signal, timeout: 2 * 60_000 },
		);
		const sheets = framesSchema.safeParse(safeJson(frames.stdout));
		if (frames.code !== 0 || !sheets.success)
			judgeError = "HyperFrames could not make the contact sheet.";
		else
			try {
				const judged = await deps.judge(
					await readFile(sheets.data.sheets[0]),
					seconds,
					signal,
				);
				judgement = judged.judgement;
				usage = judged.usage;
			} catch (cause) {
				judgeError =
					cause instanceof Error ? cause.message : "The frame judge failed.";
			}
	}
	return {
		...learnStyle(numbers, judgement),
		numbers,
		source: about,
		judgement,
		...(judgeError && { judgeError }),
		...(usage && { usage }),
	};
}

function safeJson(text: string): unknown {
	try {
		return JSON.parse(text);
	} catch {
		return null;
	}
}

export const JUDGE_PROMPT = (seconds: number) =>
	`These frames are sampled evenly from the first ${Math.round(seconds)} seconds of a video, each labelled with its time. Judge how it is edited, for someone copying its editing style (not its content).
- captions: text of the narration burned into the picture. none; sentence (a whole sentence or line at a time); karaoke (a few words with the spoken word highlighted); slam (one to three big words at a time).
- motion: what moves inside a shot, as far as stills show it: none (still pictures); slow-zoom; pan; loop (constantly animated).
- shotMix: of the shots you see, the share (whole numbers adding to 100) that are new pictures, variants (an earlier picture with a small change such as expression or a prop), crops (a closer framing of an earlier picture) and cards (text, a label or a diagram on a plain background).
- look: one short sentence on the visual style.
- notes: one short sentence on other editing you see (emphasis words, stickers, overlays, speech bubbles).`;

/** JSON schema for the judgement, as OpenAI's strict structured output wants it. */
export const judgementJsonSchema = {
	type: "object",
	additionalProperties: false,
	required: ["captions", "motion", "shotMix", "look", "notes"],
	properties: {
		captions: { type: "string", enum: ["none", "sentence", "karaoke", "slam"] },
		motion: { type: "string", enum: ["none", "slow-zoom", "pan", "loop"] },
		shotMix: {
			type: "object",
			additionalProperties: false,
			required: ["newImages", "variants", "crops", "cards"],
			properties: {
				newImages: { type: "integer" },
				variants: { type: "integer" },
				crops: { type: "integer" },
				cards: { type: "integer" },
			},
		},
		look: { type: "string" },
		notes: { type: "string" },
	},
} as const;

/** The judge for one provider, through the Director's existing sender. */
export function providerJudge(
	provider: "openai" | "anthropic",
	model: string,
	send: (
		body: Record<string, unknown>,
		signal: AbortSignal,
	) => Promise<Record<string, unknown>>,
): Judge {
	return async (sheet, seconds, signal) => {
		const image = sheet.toString("base64");
		const prompt = JUDGE_PROMPT(seconds);
		const output =
			provider === "openai"
				? await send(
						{
							model,
							input: [
								{
									role: "user",
									content: [
										{ type: "input_text", text: prompt },
										{
											type: "input_image",
											image_url: `data:image/jpeg;base64,${image}`,
										},
									],
								},
							],
							text: {
								format: {
									type: "json_schema",
									name: "reference_judgement",
									strict: true,
									schema: judgementJsonSchema,
								},
							},
						},
						signal,
					)
				: await send(
						{
							model,
							max_tokens: 1200,
							messages: [
								{
									role: "user",
									content: [
										{
											type: "image",
											source: {
												type: "base64",
												media_type: "image/jpeg",
												data: image,
											},
										},
										{
											type: "text",
											text: `${prompt}\nAnswer with only one JSON object with exactly these keys: captions, motion, shotMix {newImages, variants, crops, cards}, look, notes.`,
										},
									],
								},
							],
						},
						signal,
					);
		const text = replyText(output);
		const json = text.match(/\{[\s\S]*\}/)?.[0];
		const judged = judgementSchema.safeParse(json ? safeJson(json) : null);
		if (!judged.success)
			throw new Error("The model's judgement of the frames could not be read.");
		return {
			judgement: judged.data,
			usage: (output.usage as Record<string, unknown>) ?? undefined,
		};
	};
}

function replyText(output: Record<string, unknown>) {
	const parts: string[] = [];
	const visit = (items: unknown) => {
		if (!Array.isArray(items)) return;
		for (const item of items as Record<string, unknown>[]) {
			if (
				(item.type === "output_text" || item.type === "text") &&
				typeof item.text === "string"
			)
				parts.push(item.text);
			visit(item.content);
		}
	};
	visit(output.output);
	visit(output.content);
	return parts.join("\n");
}
