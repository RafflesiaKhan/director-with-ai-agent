import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";

/** What to fetch from a link (plan 32 · L1). `reference` is a small video for measuring. */
export const linkFetches = [
	"video",
	"audio",
	"subtitles",
	"reference",
] as const;
export type LinkFetch = (typeof linkFetches)[number];

export const linkImportRequestSchema = z
	.object({
		url: z
			.string()
			.trim()
			.max(2000)
			.url()
			.refine((url) => /^https?:\/\//i.test(url), "Only http(s) links."),
		fetch: z.enum(linkFetches),
	})
	.strict();
export type LinkImportRequest = z.infer<typeof linkImportRequestSchema>;

export type LinkInfo = {
	title: string;
	channel: string;
	duration: number | null;
	url: string;
};
export type LinkDownload = LinkInfo & { key: string; path: string };

export type RunYtDlp = (
	args: string[],
	options: { cwd: string; signal: AbortSignal },
) => Promise<{
	code: number;
	stdout: string;
	stderr: string;
	missing?: boolean;
}>;

export const runYtDlp: RunYtDlp = (args, { cwd, signal }) =>
	new Promise((done) => {
		execFile(
			"yt-dlp",
			args,
			{ cwd, signal, timeout: 10 * 60_000, maxBuffer: 20 * 1024 * 1024 },
			(error, stdout, stderr) => {
				const code = error
					? typeof error.code === "number"
						? error.code
						: 1
					: 0;
				done({
					code,
					stdout,
					stderr,
					missing: (error as NodeJS.ErrnoException | null)?.code === "ENOENT",
				});
			},
		);
	});

const FORMAT_ARGS: Record<LinkFetch, string[]> = {
	video: [
		"-f",
		"bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b",
		"--merge-output-format",
		"mp4",
	],
	audio: ["-f", "ba", "-x", "--audio-format", "mp3"],
	subtitles: [
		"--skip-download",
		"--write-subs",
		"--write-auto-subs",
		// The original-language captions first: YouTube throttles its other English tracks.
		"--sub-langs",
		"en-orig,en",
		"--ignore-errors",
		"--convert-subs",
		"srt",
	],
	// Whole file at 360p: seconds to fetch, where a 4-minute section streams in real time.
	reference: [
		"-f",
		"bv*[height<=360][ext=mp4]+ba[ext=m4a]/b[height<=360]/b",
		"--merge-output-format",
		"mp4",
	],
};

/** The same folder the local workspace uses, so downloads sit beside the projects. */
export const linkWorkspaceRoot = () =>
	process.env.OPENCUT_WORKSPACE_DIR ||
	join(process.cwd(), ".opencut-workspace");

export function linkKey(request: LinkImportRequest) {
	return createHash("sha256")
		.update(`${request.fetch}|${request.url}`)
		.digest("hex")
		.slice(0, 24);
}

const INFO = "%(.{title,channel,uploader,duration,webpage_url})j";

/**
 * Downloads one link with yt-dlp into `<root>/link-imports/<key>/`, reusing an earlier
 * download of the same link. `meta.json` is written last, so a failed run is never reused.
 */
export async function downloadFromLink(
	request: LinkImportRequest,
	{ root, run, signal }: { root: string; run: RunYtDlp; signal: AbortSignal },
): Promise<LinkDownload> {
	const key = linkKey(request);
	const dir = join(root, "link-imports", key);
	const meta = join(dir, "meta.json");
	const cached = await readFile(meta, "utf8").catch(() => null);
	if (cached)
		return {
			...(JSON.parse(cached) as LinkInfo),
			key,
			path: join(dir, await mediaFile(dir)),
		};
	await rm(dir, { recursive: true, force: true });
	await mkdir(dir, { recursive: true });
	const result = await run(
		[
			"--no-playlist",
			"--no-progress",
			"--max-filesize",
			"500M",
			...FORMAT_ARGS[request.fetch],
			// --print alone only simulates; subtitles have no move stage, so ask for the files.
			...(request.fetch === "subtitles"
				? ["--no-simulate", "--print", INFO]
				: ["--print", `after_move:${INFO}`]),
			"-o",
			"media.%(ext)s",
			"--",
			request.url,
		],
		{ cwd: dir, signal },
	);
	if (result.missing)
		throw new Error(
			"yt-dlp is not installed. Install it with `pip install -U yt-dlp` or `brew install yt-dlp`, then try again.",
		);
	const line = result.stdout.trim().split("\n").filter(Boolean).at(-1);
	const file = await mediaFile(dir).catch(() => null);
	// One subtitle track failing still fails yt-dlp; any track that arrived is enough.
	const usable = request.fetch === "subtitles" || result.code === 0;
	if (!usable || !line || !file) {
		const reason =
			result.stderr
				.split("\n")
				.filter((text) => text.startsWith("ERROR"))
				.at(-1)
				?.replace(/^ERROR:\s*/, "") ??
			(request.fetch === "subtitles"
				? "The video has no English subtitles."
				: "yt-dlp produced no file.");
		throw new Error(`Could not fetch the link. ${reason}`);
	}
	const raw = JSON.parse(line) as Record<string, unknown>;
	const info: LinkInfo = {
		title: String(raw.title ?? "Untitled"),
		channel: String(raw.channel ?? raw.uploader ?? ""),
		duration: typeof raw.duration === "number" ? raw.duration : null,
		url: String(raw.webpage_url ?? request.url),
	};
	await writeFile(meta, JSON.stringify(info));
	return { ...info, key, path: join(dir, file) };
}

async function mediaFile(dir: string) {
	const file = (await readdir(dir)).find(
		(name) => name.startsWith("media.") && !/\.(part|ytdl|json)$/.test(name),
	);
	if (!file) throw new Error("No downloaded file.");
	return file;
}

export const LINK_MIME: Record<string, string> = {
	mp4: "video/mp4",
	webm: "video/webm",
	mkv: "video/x-matroska",
	mp3: "audio/mpeg",
	m4a: "audio/mp4",
	srt: "application/x-subrip",
};
