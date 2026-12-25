import { readFile } from "node:fs/promises";
import { runHyperframesCli } from "@/hyperframes/agent-tools";
import {
	hyperframesError as error,
	notLocalHyperframesRequest,
} from "@/hyperframes/server-request";
import { libraryRoot } from "@/openfilm-library/files";
import { pageRequestSchema } from "@/openfilm-library/page-request";
import { findPage, renderPage } from "@/openfilm-library/render";

/** Renders one library page as a transparent WebM, reusing an earlier identical render. */
export async function POST(request: Request) {
	const refused = notLocalHyperframesRequest(request);
	if (refused) return refused;
	const input = pageRequestSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!input.success) return error("The request is not valid.", 400);
	if (!findPage(input.data.id))
		return error("That item is not in the library.", 404);
	try {
		const { path, key } = await renderPage(input.data, {
			root: libraryRoot(),
			runCli: runHyperframesCli,
			signal: request.signal,
		});
		return new Response(await readFile(path), {
			headers: {
				"Content-Type": "video/webm",
				"Cache-Control": "no-store",
				"X-Render-Key": key,
			},
		});
	} catch (cause) {
		return error(
			cause instanceof Error ? cause.message : "The item did not render.",
			500,
		);
	}
}
