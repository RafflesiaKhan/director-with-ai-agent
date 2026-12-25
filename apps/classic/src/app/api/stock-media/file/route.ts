import { guardProviderRequest } from "@/settings/server-keys";
import { isStockMediaUrl } from "@/stock-media/types";

const MAX_BYTES = 150 * 1024 * 1024;
export async function GET(request: Request) {
	const refused = guardProviderRequest(request);
	if (refused) return refused;
	let url = new URL(request.url).searchParams.get("url") ?? "";
	if (!isStockMediaUrl(url))
		return new Response("Unsupported stock media URL.", { status: 400 });
	try {
		const signal = AbortSignal.any([
			request.signal,
			AbortSignal.timeout(60000),
		]);
		const range = request.headers.get("range");
		const headers: Record<string, string> = {};
		if (range && /^bytes=\d+-\d*$/.test(range)) headers.Range = range;
		let response: Response | undefined;
		for (let redirects = 0; redirects < 4; redirects++) {
			response = await fetch(url, {
				signal,
				headers,
				redirect: "manual",
				cache: "no-store",
			});
			if (response.status < 300 || response.status >= 400) break;
			const location = response.headers.get("location");
			if (!location)
				return new Response("Media redirect unavailable.", { status: 502 });
			const next = new URL(location, url).href;
			if (!isStockMediaUrl(next))
				return new Response("Unsupported media redirect.", { status: 502 });
			await response.body?.cancel();
			url = next;
		}
		if (!response?.ok || !response.body)
			return new Response("Stock media download unavailable.", { status: 502 });
		const type = response.headers.get("content-type")?.split(";")[0] ?? "";
		if (!["image/jpeg", "image/png", "image/webp", "video/mp4"].includes(type))
			return new Response("Unsupported media format.", { status: 415 });
		if (Number(response.headers.get("content-length")) > MAX_BYTES)
			return new Response("This file exceeds the 150 MB import limit.", {
				status: 413,
			});
		let bytes = 0;
		const stream = response.body.pipeThrough(
			new TransformStream<Uint8Array, Uint8Array>({
				transform(chunk, controller) {
					bytes += chunk.byteLength;
					if (bytes > MAX_BYTES) throw new Error("Media is too large.");
					controller.enqueue(chunk);
				},
			}),
		);
		const resultHeaders: Record<string, string> = {
			"Content-Type": type,
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "private, max-age=86400",
		};
		const contentRange = response.headers.get("content-range");
		if (response.status === 206 && contentRange)
			resultHeaders["Content-Range"] = contentRange;
		return new Response(stream, {
			status: response.status,
			headers: resultHeaders,
		});
	} catch {
		return new Response("Could not download this media. Try again.", {
			status: 502,
		});
	}
}
