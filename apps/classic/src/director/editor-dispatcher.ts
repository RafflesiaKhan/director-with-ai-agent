import {
	editorInvocationSchema,
	editorToolSchemas,
	type EditorInvocation,
	type EditorReceipt,
	type EditorTarget,
	type Placeholder,
	validateEditorTool,
} from "./editor-tool-contract";
// The guard is independent of Classic so duplicate/conflict behavior can be tested without WASM.
export function createEditorDispatcher(host: {
	target: () => EditorTarget;
	read: () => unknown;
	create: (scenes: Placeholder[]) => unknown;
	undo: () => unknown;
	extension?: (
		name: string,
		args: unknown,
		target: EditorTarget,
		signal?: AbortSignal,
	) => unknown | Promise<unknown>;
}) {
	const receipts = new Map<
		string,
		{ request: string; receipt: Promise<EditorReceipt> }
	>();
	return (
		raw: EditorInvocation,
		signal?: AbortSignal,
	): Promise<EditorReceipt> => {
		const call = editorInvocationSchema.parse(raw),
			request = JSON.stringify(call),
			cached = receipts.get(call.id);
		if (cached)
			return cached.request === request
				? cached.receipt
				: Promise.resolve({
						target: host.target(),
						error: "Invocation ID was reused with different arguments.",
					});
		const receipt = (async (): Promise<EditorReceipt> => {
			try {
				signal?.throwIfAborted();
				const target = host.target();
				if (receipts.size >= 512)
					throw new Error(
						"Director's session operation limit was reached. Reload before another task.",
					);
				if (
					target.projectId !== call.target.projectId ||
					target.sceneId !== call.target.sceneId
				)
					throw new Error(
						"The active project or scene changed. Send a new request from the intended scene.",
					);
				if (target.revision !== call.target.revision)
					throw new Error(
						"The timeline changed during this request. No further edits were made; review it and send a new request.",
					);
				if (!validateEditorTool(call.name, call.args))
					throw new Error("Unknown editor tool or invalid arguments.");
				const value =
					call.name === "read_project"
						? host.read()
						: call.name === "create_scenes"
							? host.create(
									editorToolSchemas.create_scenes.parse(call.args).scenes,
								)
							: call.name === "undo_last_edit"
								? host.undo()
								: host.extension
									? await host.extension(
											call.name,
											call.args,
											call.target,
											signal,
										)
									: (() => {
											throw new Error("This extension adapter is unavailable.");
										})();
				return { target: host.target(), value };
			} catch (cause) {
				return {
					target: host.target(),
					error:
						cause instanceof Error ? cause.message : "Editor operation failed.",
				};
			}
		})();
		if (receipts.size < 512) receipts.set(call.id, { request, receipt });
		return receipt;
	};
}
