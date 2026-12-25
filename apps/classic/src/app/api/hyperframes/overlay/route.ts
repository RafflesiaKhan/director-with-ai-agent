import { readFile } from "node:fs/promises";
import { runHyperframesCli } from "@/hyperframes/agent-tools";
import { overlayRequestSchema, renderOverlay } from "@/hyperframes/overlays";
import {
	hyperframesError as error,
	notLocalHyperframesRequest,
	hyperframesWorkspaceRoot,
} from "@/hyperframes/server-request";

// Renders one card or callout as a transparent WebM, reusing an earlier identical render.
export async function POST(request: Request) {
	const refused = notLocalHyperframesRequest(request);
	if (refused) return refused;
	const input = overlayRequestSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!input.success) return error("The overlay request is invalid.", 400);
	try {
		const { path, key } = await renderOverlay(input.data, {
			root: hyperframesWorkspaceRoot(),
			runCli: runHyperframesCli,
			signal: request.signal,
		});
		return new Response(await readFile(path), {
			headers: {
				"Content-Type": "video/webm",
				"Cache-Control": "no-store",
				"X-Overlay-Key": key,
			},
		});
	} catch (cause) {
		return error(
			cause instanceof Error ? cause.message : "Overlay render failed.",
			500,
		);
	}
}
