import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import emoji from "./data/emoji.json";
import music from "./data/music.json";
import sounds from "./data/sounds.json";
import visuals from "./data/visuals.json";

// Server only.
const SITE = "https://openfilm.dev/library/community/v1/blobs/";
const ASSETS = "https://assets.openfilm.dev";
export const MAX_LIBRARY_FILE_BYTES = 25 * 1024 * 1024;

const MIME = {
	mp3: "audio/mpeg",
	m4a: "audio/mp4",
	png: "image/png",
	mp4: "video/mp4",
} as const;

/** Every file the catalogue names; nothing else can be asked for. */
const known = new Map<string, string>([
	...[...sounds, ...music].map((row): [string, string] => [
		String(row[4]),
		MIME[row[5] as "mp3" | "m4a"],
	]),
	...emoji.map((row): [string, string] => [String(row[3]), MIME.png]),
	...visuals.flatMap((item): [string, string][] =>
		"preview" in item && item.preview ? [[item.preview, MIME.mp4]] : [],
	),
]);
export const libraryFileType = (sha256: string) => known.get(sha256);

export const libraryRoot = () =>
	join(
		process.env.OPENCUT_WORKSPACE_DIR ||
			join(process.cwd(), ".opencut-workspace"),
		"openfilm-library",
	);

const digest = (data: Uint8Array) =>
	createHash("sha256").update(data).digest("hex");

async function limitedBody(response: Response) {
	const chunks: Uint8Array[] = [];
	let size = 0;
	const reader = response.body?.getReader();
	while (reader) {
		const { done, value } = await reader.read();
		if (done) break;
		size += value.byteLength;
		if (size > MAX_LIBRARY_FILE_BYTES) {
			await reader.cancel();
			throw new Error("The library file is too large.");
		}
		chunks.push(value);
	}
	return new Uint8Array(Buffer.concat(chunks));
}

/**
 * One catalogue file. It comes from OpenFilm's site the first time, is refused unless it
 * matches the catalogue's checksum, and is kept in `root` so later uses work offline.
 */
export async function libraryFile(
	sha256: string,
	{ root, signal }: { root: string | null; signal: AbortSignal },
): Promise<Uint8Array> {
	if (!known.has(sha256)) throw new Error("Unknown library file.");
	const path = root && join(root, "files", sha256);
	const saved = path ? await readFile(path).catch(() => null) : null;
	if (saved && digest(saved) === sha256) return saved;
	const get = (url: string, redirect: RequestRedirect) =>
		fetch(url, {
			headers: { "User-Agent": "Mozilla/5.0 (video editor library)" },
			signal,
			redirect,
			cache: "no-store",
		});
	let response = await get(`${SITE}${sha256}`, "manual");
	// The site may hand its files out from another address of its own, and nowhere else.
	const moved = response.headers.get("location");
	if (moved && new URL(moved, SITE).origin === ASSETS)
		response = await get(new URL(moved, SITE).href, "error");
	if (!response.ok)
		throw new Error(`The library site answered ${response.status}.`);
	const data = await limitedBody(response);
	if (digest(data) !== sha256)
		throw new Error("The library file did not match its checksum.");
	if (path) {
		await mkdir(join(root, "files"), { recursive: true });
		// Written under another name and moved, so a half-written file is never read.
		const partial = `${path}.${crypto.randomUUID()}`;
		await writeFile(partial, data);
		await rename(partial, path);
	}
	return data;
}
