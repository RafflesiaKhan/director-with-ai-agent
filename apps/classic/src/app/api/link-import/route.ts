import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import {
	hyperframesError as error,
	notLocalRequest,
} from "@/hyperframes/server-request";
import {
	downloadFromLink,
	LINK_MIME,
	linkImportRequestSchema,
	linkWorkspaceRoot,
	runYtDlp,
} from "@/link-import/yt-dlp";

export const runtime = "nodejs";

// Downloads a link with the local yt-dlp and returns the file (plan 32 · L1).
export async function POST(request: Request) {
	const refused = notLocalRequest(
		request,
		"Importing from a link works only in the local app.",
	);
	if (refused) return refused;
	const input = linkImportRequestSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!input.success)
		return error("Send an http(s) link and what to fetch.", 400);
	try {
		const download = await downloadFromLink(input.data, {
			root: linkWorkspaceRoot(),
			run: runYtDlp,
			signal: request.signal,
		});
		const ext = extname(download.path).slice(1).toLowerCase();
		return new Response(await readFile(download.path), {
			headers: {
				"Content-Type": LINK_MIME[ext] ?? "application/octet-stream",
				"Cache-Control": "no-store",
				"X-Link-Key": download.key,
				"X-Link-Info": encodeURIComponent(
					JSON.stringify({
						title: download.title,
						channel: download.channel,
						duration: download.duration,
						url: download.url,
						ext,
					}),
				),
			},
		});
	} catch (cause) {
		return error(
			cause instanceof Error ? cause.message : "The link could not be fetched.",
			502,
		);
	}
}
