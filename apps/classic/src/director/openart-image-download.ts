import { z } from "zod";

export async function downloadOpenArtImage(
	raw: unknown,
	fetcher: typeof fetch = fetch,
	signal?: AbortSignal,
) {
	const result = z
		.object({
			status: z.literal("COMPLETED"),
			warning: z.string().optional(),
			resources: z.array(z.object({ mediaType: z.string(), url: z.string() })),
		})
		.parse(raw);
	const resource = result.resources.find(
		(item) => item.mediaType === "image" && item.url,
	);
	if (result.warning || !resource)
		throw new Error("This OpenArt job does not have a complete image result.");
	const url = new URL(resource.url);
	if (
		url.protocol !== "https:" ||
		url.hostname !== "cdn.openart.ai" ||
		url.username ||
		url.password
	)
		throw new Error("OpenArt returned an unsupported image download host.");
	const response = await fetcher(url, {
		redirect: "error",
		signal: AbortSignal.any([
			AbortSignal.timeout(20_000),
			...(signal ? [signal] : []),
		]),
	});
	const mime = response.headers.get("content-type")?.split(";")[0];
	if (
		!response.ok ||
		!mime ||
		!["image/png", "image/jpeg", "image/webp"].includes(mime) ||
		!response.body
	)
		throw new Error("Could not download a supported OpenArt image.");
	const reader = response.body.getReader(),
		chunks: Uint8Array[] = [];
	let size = 0;
	try {
		while (true) {
			const { done, value } = await reader.read();
			if (done) break;
			size += value.byteLength;
			if (size > 20_000_000)
				throw new Error("OpenArt image exceeds the 20 MB import limit.");
			chunks.push(value);
		}
	} finally {
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
	const bytes = new Uint8Array(size);
	let offset = 0;
	for (const chunk of chunks) {
		bytes.set(chunk, offset);
		offset += chunk.length;
	}
	return new Response(bytes, {
		headers: {
			"Content-Type": mime,
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff",
		},
	});
}
