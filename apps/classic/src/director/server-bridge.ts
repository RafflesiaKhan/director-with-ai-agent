import type { SpecialistTask } from "./specialist-contract";
import { createTurnExecutor, type Execute } from "./turn-tools";
import {
	editorReceiptSchema,
	toolResultRequestSchema,
	type EditorReceipt,
	type EditorTarget,
} from "./editor-tool-contract";

const pending = new Map<string, (receipt: EditorReceipt) => void>();

export function acceptEditorResult(body: unknown): Response {
	const parsed = toolResultRequestSchema.safeParse(body);
	if (!parsed.success)
		return Response.json({ error: "Invalid editor result." }, { status: 400 });
	const accept = pending.get(parsed.data.token);
	if (!accept)
		return Response.json(
			{ error: "Editor operation expired or was already acknowledged." },
			{ status: 409 },
		);
	pending.delete(parsed.data.token);
	accept(parsed.data.receipt);
	return Response.json(
		{ accepted: true },
		{ headers: { "Cache-Control": "no-store" } },
	);
}

export function streamEditorTurn(
	request: Request,
	initial: EditorTarget,
	work: (
		execute: Execute,
		signal: AbortSignal,
		report: (task: SpecialistTask) => void,
	) => Promise<Response>,
	{
		timeoutMs = 60_000,
		name = "Director",
	}: { timeoutMs?: number; name?: "Director" | "Editor" } = {},
) {
	const abort = new AbortController();
	const signal = AbortSignal.any([
		request.signal,
		abort.signal,
		AbortSignal.timeout(timeoutMs),
	]);
	let cancelled = false;
	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const emit = (event: unknown) => {
				signal.throwIfAborted();
				controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
			};
			const execute = createTurnExecutor(
				initial,
				signal,
				async (invocation) => {
					if (pending.size >= 32)
						throw new Error("Too many pending editor operations.");
					const token = crypto.randomUUID();
					return new Promise<EditorReceipt>((resolve, reject) => {
						const cancel = () => {
							clearTimeout(timer);
							pending.delete(token);
							reject(signal.reason ?? new Error("Editor disconnected."));
						};
						const timer = setTimeout(() => {
							pending.delete(token);
							signal.removeEventListener("abort", cancel);
							reject(new Error("Editor did not acknowledge the operation."));
						}, 25_000);
						pending.set(token, (value) => {
							clearTimeout(timer);
							signal.removeEventListener("abort", cancel);
							resolve(editorReceiptSchema.parse(value));
						});
						signal.addEventListener("abort", cancel, { once: true });
						try {
							emit({ type: "tool_request", token, invocation });
						} catch (cause) {
							clearTimeout(timer);
							pending.delete(token);
							reject(cause);
						}
					});
				},
			);
			try {
				const response = await work(execute, signal, (task) =>
					emit({ type: "specialist", task }),
				);
				emit({
					type: "reply",
					status: response.status,
					data: await response.json(),
				});
			} catch {
				if (!signal.aborted)
					emit({
						type: "reply",
						status: 502,
						data: {
							error: `${name === "Editor" ? "The Editor's connection failed." : "Director's editor connection failed."} Inspect the timeline before retrying; an edit may already have completed.`,
						},
					});
			} finally {
				if (!cancelled) controller.close();
			}
		},
		cancel() {
			cancelled = true;
			abort.abort();
		},
	});
	return new Response(stream, {
		headers: {
			"Content-Type": "application/x-ndjson",
			"Cache-Control": "no-store",
		},
	});
}
