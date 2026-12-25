import {
	libraryFile,
	libraryFileType,
	libraryRoot,
} from "@/openfilm-library/files";
import {
	guardProviderRequest,
	localProviderRequest,
	providerError,
} from "@/settings/server-keys";

/** One sound, song, emoji or preview from the library, by the checksum in our catalogue. */
export async function GET(request: Request) {
	const refused = guardProviderRequest(request);
	if (refused) return refused;
	const sha256 = new URL(request.url).searchParams.get("sha256") ?? "";
	const type = libraryFileType(sha256);
	if (!type) return providerError("That file is not in the library.", 404);
	try {
		const data = await libraryFile(sha256, {
			root: localProviderRequest(request) ? libraryRoot() : null,
			signal: AbortSignal.any([request.signal, AbortSignal.timeout(60_000)]),
		});
		const headers: Record<string, string> = {
			"Content-Type": type,
			"Cache-Control": "private, max-age=31536000, immutable",
			"X-Content-Type-Options": "nosniff",
			"Accept-Ranges": "bytes",
		};
		const range = request.headers.get("range")?.match(/^bytes=(\d+)-(\d*)$/);
		if (range) {
			const start = Number(range[1]);
			const end = Math.min(
				range[2] ? Number(range[2]) : data.byteLength - 1,
				data.byteLength - 1,
			);
			if (start > end)
				return new Response(null, {
					status: 416,
					headers: { "Content-Range": `bytes */${data.byteLength}` },
				});
			headers["Content-Range"] = `bytes ${start}-${end}/${data.byteLength}`;
			return new Response(new Uint8Array(data.slice(start, end + 1)), {
				status: 206,
				headers,
			});
		}
		return new Response(new Uint8Array(data), { headers });
	} catch {
		return providerError(
			"Could not get this from the library. Check your connection and try again; items you have already used still work.",
			502,
		);
	}
}
