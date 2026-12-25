import { guardProviderRequest } from "@/settings/server-keys";
import { musicRequestSchema } from "@/music/types";
import { searchMusic } from "@/music/providers";
export async function GET(request: Request) {
	const refused = guardProviderRequest(request);
	if (refused) return refused;
	const p = new URL(request.url).searchParams;
	const input = musicRequestSchema.safeParse({
		provider: p.get("provider"),
		query: p.get("query"),
		page: p.get("page") ?? "1",
	});
	if (!input.success)
		return Response.json(
			{
				error:
					"Enter a music query (1–300 characters) and a valid source/page.",
			},
			{ status: 400 },
		);
	try {
		return Response.json(
			await searchMusic(
				input.data,
				AbortSignal.any([request.signal, AbortSignal.timeout(20000)]),
			),
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch (error) {
		return Response.json(
			{
				error:
					error instanceof Error &&
					/^Music (provider|search limit)/.test(error.message)
						? error.message
						: "Music search failed. Try again.",
			},
			{ status: 502 },
		);
	}
}
