import { join } from "node:path";
import { localProviderRequest } from "@/settings/server-keys";

export function hyperframesError(message: string, status: number) {
	return Response.json(
		{ error: message },
		{ status, headers: { "Cache-Control": "no-store" } },
	);
}

// Projects live in a local folder; HYPERFRAMES_WORKSPACE_DIR points at an
// existing folder of HyperFrames projects instead of the default.
export function hyperframesWorkspaceRoot() {
	return (
		process.env.HYPERFRAMES_WORKSPACE_DIR?.trim() ||
		join(process.cwd(), ".opencut-workspace", "hyperframes")
	);
}

export function notLocalHyperframesRequest(request: Request) {
	return notLocalRequest(
		request,
		"HyperFrames is only available from a local OpenCut page.",
	);
}

/** Refuses anything but a same-origin request from the local app (CLI and file features). */
export function notLocalRequest(request: Request, message: string) {
	const host = request.headers.get("host") ?? "";
	const site = request.headers.get("sec-fetch-site");
	const origin = request.headers.get("origin");
	return !localProviderRequest(request) ||
		(site && site !== "same-origin" && site !== "none") ||
		((origin || request.method === "POST") && origin !== `http://${host}`)
		? hyperframesError(message, 403)
		: null;
}
