import {
	editorReceiptSchema,
	editorTargetSchema,
	isEditorReadTool,
	type EditorInvocation,
	type EditorReceipt,
	type EditorTarget,
} from "./editor-tool-contract";

export type Execute = (
	name: string,
	args: unknown,
) => Promise<Record<string, unknown>>;

export function createTurnExecutor(
	initial: EditorTarget,
	signal: AbortSignal,
	invoke: (call: EditorInvocation) => Promise<EditorReceipt>,
): Execute {
	let target = editorTargetSchema.parse(initial);
	/** Why the turn stopped; later calls repeat it so the reply can say what went wrong. */
	let conflict: string | undefined;
	let observed = false,
		mutated = false,
		// The Editor may fix a reported plan and save again; other edits stay one per turn.
		planSaves = 0;
	return async (name, args) => {
		signal.throwIfAborted();
		if (conflict)
			return {
				error: `This turn stopped after: ${conflict} Tell the creator that reason; they can send a new request after reviewing the timeline.`,
			};
		if (!isEditorReadTool(name) && !observed)
			return { error: "Read the live project before editing." };
		const planSave = name === "save_edit_plan";
		if (planSave && planSaves >= 3)
			return {
				error:
					"The edit plan was already saved 3 times in this turn. Ask the creator before saving again.",
			};
		if (planSave) planSaves++;
		else if (!isEditorReadTool(name) && mutated)
			return {
				error:
					"An edit already completed in this turn. Inspect the timeline rather than repeating it.",
			};
		const invocation: EditorInvocation = {
			id: crypto.randomUUID(),
			name,
			args,
			target,
		};
		const receipt = editorReceiptSchema.parse(await invoke(invocation));
		if (
			receipt.target.projectId !== target.projectId ||
			receipt.target.sceneId !== target.sceneId
		) {
			conflict = "Active project or scene changed.";
			return { error: conflict };
		}
		if (receipt.error) {
			conflict = receipt.error;
			return { error: receipt.error };
		}
		target = receipt.target;
		if (name === "read_project") observed = true;
		else if (!isEditorReadTool(name)) mutated = true;
		return { value: receipt.value };
	};
}
