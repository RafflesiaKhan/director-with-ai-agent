import type { MediaAsset } from "@/media/types";
import type { LinkImportRequest, LinkInfo } from "./yt-dlp";

/** Provider name on assets imported from a link; `assetId` is the server's download key. */
export const LINK_PROVIDER = "Link (yt-dlp)";
const SUBTITLE_CHARS = 20_000;

/** Asks the local app to fetch a link with yt-dlp (plan 32 · L1). */
export async function fetchLink(
	request: LinkImportRequest,
	signal?: AbortSignal,
): Promise<{ key: string; info: LinkInfo & { ext: string }; file: File }> {
	const response = await fetch("/api/link-import", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify(request),
		signal,
	});
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error ?? "The link could not be fetched.");
	}
	const info = JSON.parse(
		decodeURIComponent(response.headers.get("X-Link-Info") ?? "%7B%7D"),
	) as LinkInfo & { ext: string };
	const blob = await response.blob();
	return {
		key: response.headers.get("X-Link-Key") ?? "",
		info,
		file: new File([blob], `${safeName(info.title)}.${info.ext}`, {
			type: blob.type,
		}),
	};
}

export function linkSource(
	info: LinkInfo,
	key: string,
): NonNullable<MediaAsset["source"]> {
	return {
		provider: LINK_PROVIDER,
		assetId: key,
		url: info.url,
		license: "Not checked: the creator's own video or a reference for analysis",
		// No licence page is known for a link; the source page is where rights are checked.
		licenseUrl: info.url,
		attribution: info.channel ? `${info.title} — ${info.channel}` : info.title,
	};
}

/** One "[m:ss] words" line per caption line, without the rolling repeats of auto captions. */
export function subtitleText(srt: string) {
	const lines: string[] = [];
	let recent: string[] = [];
	for (const cue of srt.replace(/\r/g, "").split(/\n\n+/)) {
		const [, time, ...text] = cue.split("\n");
		const start = time?.match(/^(\d+):(\d+):(\d+)/);
		if (!start) continue;
		const seconds = +start[1] * 3600 + +start[2] * 60 + +start[3];
		for (const raw of text) {
			const line = raw.replace(/<[^>]+>/g, "").trim();
			if (!line || recent.includes(line)) continue;
			lines.push(
				`[${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}] ${line}`,
			);
			recent = [...recent.slice(-2), line];
		}
	}
	const text = lines.join("\n");
	return {
		text: text.slice(0, SUBTITLE_CHARS),
		truncated: text.length > SUBTITLE_CHARS,
	};
}

const safeName = (title: string) =>
	title
		.replace(/[\\/:*?"<>|]+/g, " ")
		.trim()
		.slice(0, 80) || "link";
