import { expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	downloadFromLink,
	linkImportRequestSchema,
	linkKey,
	type RunYtDlp,
} from "./yt-dlp";

const url = "https://www.youtube.com/watch?v=abc";
const info = JSON.stringify({
	title: "A talk",
	channel: "Some channel",
	duration: 61.5,
	webpage_url: url,
});

test("only http(s) links and known fetches are accepted", () => {
	expect(
		linkImportRequestSchema.safeParse({ url, fetch: "video" }).success,
	).toBe(true);
	expect(
		linkImportRequestSchema.safeParse({
			url: "file:///etc/passwd",
			fetch: "video",
		}).success,
	).toBe(false);
	expect(
		linkImportRequestSchema.safeParse({ url: "--exec=rm", fetch: "audio" })
			.success,
	).toBe(false);
	expect(linkImportRequestSchema.safeParse({ url, fetch: "all" }).success).toBe(
		false,
	);
});

test("downloads once, reuses the download, and passes the link after --", async () => {
	const root = await mkdtemp(join(tmpdir(), "link-"));
	const calls: string[][] = [];
	const run: RunYtDlp = async (args, { cwd }) => {
		calls.push(args);
		await writeFile(join(cwd, "media.mp3"), "mp3");
		return { code: 0, stdout: `${info}\n`, stderr: "" };
	};
	const signal = new AbortController().signal;
	const request = { url, fetch: "audio" as const };
	const first = await downloadFromLink(request, { root, run, signal });
	expect(first).toEqual({
		title: "A talk",
		channel: "Some channel",
		duration: 61.5,
		url,
		key: linkKey(request),
		path: join(root, "link-imports", linkKey(request), "media.mp3"),
	});
	expect(calls[0].slice(-2)).toEqual(["--", url]);
	expect(calls[0]).toContain("--no-playlist");
	expect(calls[0]).toContain("-x");
	expect(await downloadFromLink(request, { root, run, signal })).toEqual(first);
	expect(calls).toHaveLength(1);
	expect(linkKey(request)).not.toBe(linkKey({ url, fetch: "video" }));
});

test("subtitles ask for the files, not a simulation", async () => {
	const root = await mkdtemp(join(tmpdir(), "link-"));
	let args: string[] = [];
	const run: RunYtDlp = async (given, { cwd }) => {
		args = given;
		await writeFile(
			join(cwd, "media.en.srt"),
			"1\n00:00:00,000 --> 00:00:01,000\nHi\n",
		);
		// One track was throttled; the one that arrived is used.
		return {
			code: 1,
			stdout: info,
			stderr: "ERROR: Unable to download video subtitles for 'en': HTTP Error 429",
		};
	};
	const result = await downloadFromLink(
		{ url, fetch: "subtitles" },
		{ root, run, signal: new AbortController().signal },
	);
	expect(args).toContain("--no-simulate");
	expect(args).toContain("--skip-download");
	expect(result.path.endsWith("media.en.srt")).toBe(true);
});

test("a failure is reported and never reused; a missing yt-dlp says how to install it", async () => {
	const root = await mkdtemp(join(tmpdir(), "link-"));
	const signal = new AbortController().signal;
	let fail = true;
	const run: RunYtDlp = async (_args, { cwd }) => {
		if (fail)
			return {
				code: 1,
				stdout: "",
				stderr: "WARNING: x\nERROR: [youtube] abc: Video unavailable",
			};
		await writeFile(join(cwd, "media.mp4"), "mp4");
		return { code: 0, stdout: info, stderr: "" };
	};
	const request = { url, fetch: "video" as const };
	await expect(
		downloadFromLink(request, { root, run, signal }),
	).rejects.toThrow(
		"Could not fetch the link. [youtube] abc: Video unavailable",
	);
	fail = false;
	expect((await downloadFromLink(request, { root, run, signal })).title).toBe(
		"A talk",
	);
	const missing: RunYtDlp = async () => ({
		code: 1,
		stdout: "",
		stderr: "",
		missing: true,
	});
	await expect(
		downloadFromLink({ url, fetch: "audio" }, { root, run: missing, signal }),
	).rejects.toThrow("yt-dlp is not installed");
});
