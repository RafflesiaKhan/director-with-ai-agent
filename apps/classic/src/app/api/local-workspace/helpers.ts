import { localProviderRequest } from "@/settings/server-keys";
import { z } from "zod";
import {
	WorkspaceError,
	MAX_WORKSPACE_JSON,
} from "@/services/storage/workspace-files";

export function guardLocalWorkspace(request: Request) {
	const host = request.headers.get("host") ?? "",
		origin = request.headers.get("origin"),
		site = request.headers.get("sec-fetch-site");
	if (
		!localProviderRequest(request) ||
		request.headers.get("X-OpenCut-Workspace") !== "1" ||
		(site && !["same-origin", "none"].includes(site)) ||
		(origin && origin !== `http://${host}`) ||
		(request.method !== "GET" && origin !== `http://${host}`)
	)
		throw new WorkspaceError(
			"Local workspace requests must come from this local editor.",
			403,
		);
}

export async function readWorkspaceJson(request: Request) {
	const reader = request.body?.getReader();
	if (!reader) throw new WorkspaceError("Missing JSON body.", 400);
	const chunks: Uint8Array[] = [];
	let bytes = 0;
	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			bytes += value.length;
			if (bytes > MAX_WORKSPACE_JSON) {
				await reader.cancel();
				throw new WorkspaceError("Workspace record too large.", 413);
			}
			chunks.push(value);
		}
		return JSON.parse(Buffer.concat(chunks).toString("utf8"));
	} finally {
		reader.releaseLock();
	}
}

export function workspaceErrorStatus(cause: unknown) {
	return cause instanceof WorkspaceError
		? cause.status
		: cause instanceof z.ZodError ||
				cause instanceof SyntaxError ||
				cause instanceof URIError
			? 400
			: 500;
}
