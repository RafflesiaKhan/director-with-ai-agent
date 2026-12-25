import { guardProviderRequest } from "@/settings/server-keys";
import { resolveMusicItem } from "@/music/providers";
import { AudioDownloadError, downloadAudio } from "@/music/download";
import { musicIdSchema } from "@/music/types";
export { MAX_MUSIC_BYTES } from "@/music/download";
export async function GET(request: Request) {
	const refused = guardProviderRequest(request);
	if (refused) return refused;
	const p = new URL(request.url).searchParams;
	const input = musicIdSchema.safeParse({
		provider: p.get("provider"),
		id: p.get("id"),
	});
	if (!input.success)
		return new Response("Invalid music item.", { status: 400 });
	try {
		const signal = AbortSignal.any([
			request.signal,
			AbortSignal.timeout(60000),
		]);
		const item = await resolveMusicItem(
			input.data.provider,
			input.data.id,
			signal,
		);
		if (!item)
			return new Response(
				"This track has no supported download/licence. Choose another result.",
				{ status: 422 },
			);
		const range = request.headers.get("range");
		const audio = await downloadAudio(item.audioUrl, signal, {
			range: range ?? undefined,
		});
		const resultHeaders: Record<string, string> = {
			"Content-Type": audio.mime,
			"X-Content-Type-Options": "nosniff",
			"Cache-Control": "private, max-age=3600",
			"Accept-Ranges": "bytes",
		};
		if (audio.contentRange) resultHeaders["Content-Range"] = audio.contentRange;
		return new Response(audio.body, {
			status: audio.status,
			headers: resultHeaders,
		});
	} catch (cause) {
		if (cause instanceof AudioDownloadError)
			return new Response(cause.message, { status: cause.status });
		return new Response(
			"Could not load music. Try another track or retry later.",
			{ status: 502 },
		);
	}
}
