import { directorRequestSchema } from "@/director/contract";
import { directorModels } from "@/director/models";
import { acceptEditorResult, streamEditorTurn } from "@/director/server-bridge";
import { runDirectorTurn } from "@/director/turn";
import { directorSender } from "@/director/provider-server";
import {
	guardProviderRequest,
	localProviderRequest,
	providerError as error,
	providerKey,
} from "@/settings/server-keys";

// Hosted turns are bounded at 55 s; local turns stream through the bridge.
export const maxDuration = 60;

export async function POST(request: Request) {
	const denied = guardProviderRequest(request);
	if (denied) return denied;
	if (
		request.headers.get("content-type")?.split(";")[0] !== "application/json"
	) {
		return error("Expected a JSON Director request.", 415);
	}

	const raw = await request.text();
	if (raw.length > 100_000)
		return error("The Director request is too large.", 413);
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		return error("The Director request is invalid.", 400);
	}
	if (
		typeof body === "object" &&
		body !== null &&
		"type" in body &&
		body.type === "director_tool_result"
	)
		return localProviderRequest(request)
			? acceptEditorResult(body)
			: error("This acknowledgement is available in the local app.", 403);
	const input = directorRequestSchema.safeParse(body);
	if (!input.success)
		return error("The Director request has invalid project context.", 400);

	const { provider, model: modelId, bridge, role, projectId } = input.data;
	const model = directorModels.find(
		({ id, provider: owner }) => id === modelId && owner === provider,
	);
	if (!model) return error("Select an available model for this provider.", 400);

	const { key, refused } = providerKey(request, provider);
	if (refused) return refused;
	const local = localProviderRequest(request);
	const send = directorSender(provider, key, local, {
		job: role === "editor" ? "editor" : "chat",
		projectId,
	});
	if (bridge && (provider === "openai" || provider === "anthropic")) {
		if (!local)
			return error(
				"Open a hosted Director or Editor turn from the editor panel.",
				400,
			);
		return streamEditorTurn(
			request,
			bridge,
			(execute, signal, report) =>
				runDirectorTurn(input.data, send, signal, execute, report),
			{
				timeoutMs: role === "editor" ? 180_000 : 60_000,
				name: role === "editor" ? "Editor" : "Director",
			},
		);
	}
	return runDirectorTurn(
		input.data,
		send,
		local
			? request.signal
			: AbortSignal.any([request.signal, AbortSignal.timeout(55_000)]),
	);
}
