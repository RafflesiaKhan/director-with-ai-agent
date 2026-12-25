import { isMusicAudioUrl } from "./types";
import { MUSIC_USER_AGENT } from "./providers";

export const MAX_MUSIC_BYTES = 50 * 1024 * 1024;

export class AudioDownloadError extends Error {
	constructor(
		message: string,
		readonly status: 400 | 413 | 415 | 502,
	) {
		super(message);
	}
}

const MIME_EXTENSIONS: Record<string, string> = {
	"audio/mpeg": "mp3",
	"audio/mp3": "mp3",
	"audio/wav": "wav",
	"audio/x-wav": "wav",
	"audio/ogg": "ogg",
	"application/ogg": "ogg",
	"audio/flac": "flac",
	"audio/x-flac": "flac",
	"audio/mp4": "m4a",
};

export interface DownloadedAudio {
	body: ReadableStream<Uint8Array>;
	mime: string;
	extension: string;
	status: number;
	contentRange?: string;
}

export async function downloadAudio(
	initialUrl: string,
	signal: AbortSignal,
	options: { allowUrl?: (url: string) => boolean; range?: string } = {},
): Promise<DownloadedAudio> {
	let url = initialUrl;
	let response: Response | undefined;
	const headers: Record<string, string> = { "User-Agent": MUSIC_USER_AGENT };
	if (options.range && /^bytes=\d+-\d*$/.test(options.range))
		headers.Range = options.range;
	for (let redirect = 0; redirect < 4; redirect++) {
		if (!(options.allowUrl ?? isMusicAudioUrl)(url))
			throw new AudioDownloadError("Unsupported audio host.", 400);
		response = await fetch(url, {
			headers,
			signal,
			redirect: "manual",
			cache: "no-store",
		});
		if (response.status < 300 || response.status >= 400) break;
		const location = response.headers.get("location");
		await response.body?.cancel();
		if (!location)
			throw new AudioDownloadError("Audio redirect unavailable.", 502);
		url = new URL(location, url).href;
	}
	if (!response?.ok || !response.body)
		throw new AudioDownloadError("Audio download unavailable.", 502);
	const mime = response.headers.get("content-type")?.split(";")[0].trim() ?? "";
	const extension = MIME_EXTENSIONS[mime];
	if (!extension)
		throw new AudioDownloadError("Unsupported audio format.", 415);
	if (Number(response.headers.get("content-length")) > MAX_MUSIC_BYTES) {
		await response.body.cancel();
		throw new AudioDownloadError("Audio import exceeds 50 MB.", 413);
	}
	let bytes = 0;
	const body = response.body.pipeThrough(
		new TransformStream<Uint8Array, Uint8Array>({
			transform(chunk, controller) {
				bytes += chunk.byteLength;
				if (bytes > MAX_MUSIC_BYTES)
					throw new AudioDownloadError("Audio import exceeds 50 MB.", 413);
				controller.enqueue(chunk);
			},
		}),
	);
	return {
		body,
		mime,
		extension,
		status: response.status,
		...(response.status === 206 && response.headers.get("content-range")
			? { contentRange: response.headers.get("content-range") ?? undefined }
			: {}),
	};
}
