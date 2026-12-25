import { isLocalWorkspace } from "@/services/storage/local-workspace";
import { providerFetch } from "@/settings/browser-keys";
import type { DirectorProvider } from "./models";
import { directorRequestSchema } from "./contract";
import { createTurnExecutor } from "./turn-tools";
import { z } from "zod";
import {
	specialistTaskSchema,
	type SpecialistTask,
} from "./specialist-contract";
import { isEditorReadTool } from "./editor-tool-contract";
import {
	editorInvocationSchema,
	type EditorInvocation,
	type EditorReceipt,
} from "./editor-tool-contract";

const eventSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("specialist"), task: specialistTaskSchema }),
	z.object({
		type: z.literal("tool_request"),
		token: z.string().uuid(),
		invocation: editorInvocationSchema,
	}),
	z.object({
		type: z.literal("reply"),
		status: z.number().int(),
		data: z.unknown(),
	}),
]);

export async function readDirectorStream(
	response: Response,
	signal: AbortSignal,
	dispatch: (
		call: EditorInvocation,
		signal?: AbortSignal,
	) => EditorReceipt | Promise<EditorReceipt>,
	onActivity: (name: string) => void,
	onSpecialist?: (task: SpecialistTask) => void | Promise<void>,
	name: "Director" | "Editor" = "Director",
): Promise<unknown> {
	if (!response.body) throw new Error(`Missing ${name} stream.`);
	const reader = response.body.getReader();
	const cancel = () => {
		void reader.cancel(signal.reason).catch(() => {});
	};
	signal.addEventListener("abort", cancel, { once: true });
	const decoder = new TextDecoder();
	let buffer = "",
		reply: unknown,
		finished = false,
		edited = false;
	try {
		while (true) {
			signal.throwIfAborted();
			const { done, value } = await reader.read();
			signal.throwIfAborted();
			buffer += decoder.decode(value, { stream: !done });
			if (buffer.length > 1_000_000)
				throw new Error(`${name} response exceeded the limit.`);
			while (buffer.includes("\n")) {
				const boundary = buffer.indexOf("\n");
				const line = buffer.slice(0, boundary);
				buffer = buffer.slice(boundary + 1);
				if (!line.trim()) continue;
				const event = eventSchema.parse(JSON.parse(line));
				if (event.type === "specialist") {
					if (finished)
						throw new Error("Unexpected specialist event after final reply.");
					await onSpecialist?.(event.task);
					onActivity("story_director");
				} else if (event.type === "reply") {
					if (event.status >= 400) {
						const parsed = z
							.object({ error: z.string() })
							.safeParse(event.data);
						throw new Error(
							(parsed.success ? parsed.data.error : `${name} failed.`) +
								(edited
									? " Check the timeline before retrying; an edit completed during this request."
									: ""),
						);
					}
					reply = event.data;
					finished = true;
				} else {
					if (finished) throw new Error("Unexpected tool after final reply.");
					signal.throwIfAborted();
					onActivity(event.invocation.name);
					const receipt = await dispatch(event.invocation, signal);
					if (!receipt.error && !isEditorReadTool(event.invocation.name))
						edited = true;
					const ack = await fetch("/api/director", {
						method: "POST",
						headers: { "Content-Type": "application/json" },
						signal,
						body: JSON.stringify({
							type: "director_tool_result",
							token: event.token,
							receipt,
						}),
					});
					if (!ack.ok)
						throw new Error(
							"The editor acknowledgement failed. Inspect the timeline before retrying; the operation may already have completed.",
						);
				}
			}
			if (done) break;
		}
		if (!finished || buffer.trim())
			throw new Error(
				`${name} disconnected before confirming completion. Inspect the timeline before retrying.`,
			);
		return reply;
	} finally {
		signal.removeEventListener("abort", cancel);
		await reader.cancel().catch(() => {});
		reader.releaseLock();
	}
}

export async function requestDirectorTurn(
	input: z.input<typeof directorRequestSchema>,
	signal: AbortSignal,
	dispatch: (
		call: EditorInvocation,
		signal: AbortSignal,
	) => Promise<EditorReceipt>,
	onActivity: (name: string) => void,
	onSpecialist: (task: SpecialistTask) => void | Promise<void>,
	name: "Director" | "Editor",
): Promise<unknown> {
	const parsed = directorRequestSchema.parse(input);
	const { provider, bridge } = parsed;
	const post = (path: string, body: unknown, requestSignal: AbortSignal) =>
		providerFetch(path, provider as DirectorProvider, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			signal: requestSignal,
			body: JSON.stringify(body),
		});
	let response: Response;
	let data: unknown;
	let edited = false;
	if (
		!isLocalWorkspace() &&
		bridge &&
		(provider === "openai" || provider === "anthropic")
	) {
		const { runDirectorTurn } = await import("./turn");
		const turnSignal = AbortSignal.any([
			signal,
			AbortSignal.timeout(name === "Editor" ? 180_000 : 60_000),
		]);
		const execute = createTurnExecutor(bridge, turnSignal, async (call) => {
			onActivity(call.name);
			const receipt = await dispatch(call, turnSignal);
			if (!receipt.error && !isEditorReadTool(call.name)) edited = true;
			return receipt;
		});
		// Record specialist events before any subsequent browser tool can modify the project.
		let specialist = Promise.resolve();
		response = await runDirectorTurn(
			parsed,
			async (body, providerSignal) => {
				await specialist;
				const result = await post(
					`/api/director/provider?provider=${provider}`,
					body,
					providerSignal,
				);
				if (!result.ok) throw result;
				return result.json();
			},
			turnSignal,
			async (tool, args) => {
				await specialist;
				return execute(tool, args);
			},
			(task) => {
				onActivity("story_director");
				specialist = specialist.then(() => onSpecialist(task));
				void specialist.catch(() => {});
			},
		);
		await specialist;
		data = await response.json();
	} else {
		response = await post("/api/director", parsed, signal);
		data = response.headers
			.get("Content-Type")
			?.includes("application/x-ndjson")
			? await readDirectorStream(
					response,
					signal,
					(call, toolSignal) => dispatch(call, toolSignal ?? signal),
					onActivity,
					onSpecialist,
					name,
				)
			: await response.json();
	}
	if (!response.ok) {
		const result = z.object({ error: z.string() }).safeParse(data);
		throw new Error(
			(result.success ? result.data.error : `Could not reach the ${name}.`) +
				(edited
					? " Check the timeline before retrying; an edit completed during this request."
					: ""),
		);
	}
	return data;
}
