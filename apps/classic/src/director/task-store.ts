import type { JournalStorage } from "@/services/storage/local-workspace";
import {
	specialistTaskSchema,
	type SpecialistTask,
} from "./specialist-contract";
import { isEditorReadTool } from "./editor-tool-contract";
import { z } from "zod";
import {
	directorRequestSchema,
	directorToolCallSchema,
	directorUsageSchema,
} from "./contract";
import {
	editorInvocationSchema,
	editorReceiptSchema,
	type EditorInvocation,
	type EditorReceipt,
} from "./editor-tool-contract";

const operationSchema = z.object({
	invocation: editorInvocationSchema,
	startedAt: z.number(),
	receipt: editorReceiptSchema.optional(),
});
export const directorTaskSchema = z.object({
	schemaVersion: z.literal(1),
	id: z.string().uuid(),
	projectId: z.string().min(1).max(200),
	sceneId: z.string().min(1).max(200),
	question: z.string().min(1).max(2000),
	answer: z.string().max(10000),
	model: z.string().max(200),
	provider: directorRequestSchema.shape.provider,
	modelId: z.string().max(200),
	status: z.enum(["running", "completed", "stopped", "failed", "interrupted"]),
	createdAt: z.number(),
	updatedAt: z.number(),
	clips: directorRequestSchema.shape.project.shape.clips,
	toolCalls: z.array(directorToolCallSchema).max(12).optional(),
	usage: directorUsageSchema.optional(),
	operations: z.array(operationSchema).max(12),
	specialists: z.array(specialistTaskSchema).max(1).default([]),
	error: z.string().max(2000).optional(),
});
export type DirectorTask = z.infer<typeof directorTaskSchema>;

type Start = Pick<
	DirectorTask,
	"question" | "sceneId" | "model" | "provider" | "modelId"
>;
type Final = Partial<
	Pick<DirectorTask, "answer" | "clips" | "toolCalls" | "usage" | "error">
>;

// Separate keys prevent unrelated tasks from overwriting one shared history array.
// The Director keeps the original keys so existing histories still load; the Editor adds "editor:".
export function createTaskStore(
	storage: JournalStorage,
	projectId: string,
	role: "director" | "editor" = "director",
) {
	const prefix = `opencut-director-task:v1:${encodeURIComponent(projectId)}:${role === "editor" ? "editor:" : ""}`;
	const key = (id: string) => prefix + id;
	let pending: Promise<unknown> = Promise.resolve();
	const serial = <T>(work: () => Promise<T>): Promise<T> => {
		const next = pending.then(work);
		pending = next.catch(() => {});
		return next;
	};
	const get = async (id: string): Promise<DirectorTask> => {
		const raw = await storage.getItem(key(id));
		if (!raw) throw new Error("Director task history is missing.");
		const task = directorTaskSchema.parse(JSON.parse(raw));
		if (task.projectId !== projectId || task.id !== id)
			throw new Error("Director task history has an invalid project identity.");
		return task;
	};
	const write = async (task: DirectorTask) => {
		const valid = directorTaskSchema.parse(task),
			raw = JSON.stringify(valid);
		if (raw.length > 1_000_000)
			throw new Error(
				"Director task history exceeded its storage limit. No further operations will run.",
			);
		try {
			await storage.setItem(key(task.id), raw);
		} catch {
			throw new Error(
				"Director could not save task history. Check workspace storage before continuing.",
			);
		}
		return valid;
	};
	return {
		projectId,
		get,
		list: async () => {
			const keys = storage.keys
				? await storage.keys()
				: Array.from(
						{ length: storage.length ?? 0 },
						(_, index) => storage.key?.(index) ?? "",
					);
			const tasks: DirectorTask[] = [];
			// Task ids are UUIDs, so a further ":" is another role's key under this prefix.
			for (const storedKey of keys)
				if (
					storedKey.startsWith(prefix) &&
					!storedKey.slice(prefix.length).includes(":")
				)
					tasks.push(await get(storedKey.slice(prefix.length)));
			return tasks.sort(
				(a, b) => a.createdAt - b.createdAt || a.id.localeCompare(b.id),
			);
		},
		start: (input: Start) =>
			serial(async () => {
				const now = Date.now();
				return write({
					...input,
					schemaVersion: 1,
					id: crypto.randomUUID(),
					projectId,
					status: "running",
					answer: "",
					clips: [],
					operations: [],
					specialists: [],
					createdAt: now,
					updatedAt: now,
				});
			}),
		finish: (
			id: string,
			status: Exclude<DirectorTask["status"], "running">,
			result: Final = {},
		) =>
			serial(async () => {
				const task = await get(id);
				if (task.status !== "running") return task;
				return write({
					...task,
					...result,
					status,
					updatedAt: Date.now(),
					specialists: task.specialists.map((child) =>
						child.status === "running"
							? {
									...child,
									status: status === "stopped" ? "stopped" : "interrupted",
									finishedAt: Date.now(),
								}
							: child,
					),
				});
			}),
		specialist: (id: string, child: SpecialistTask) =>
			serial(async () => {
				const task = await get(id);
				if (task.status !== "running") return task;
				const previous = task.specialists[0];
				if (previous && previous.id !== child.id)
					throw new Error("This task already owns a different specialist.");
				if (previous && previous.status !== "running") return task;
				return write({ ...task, specialists: [child], updatedAt: Date.now() });
			}),
		beforeTool: (id: string, invocation: EditorInvocation) =>
			serial(async () => {
				const task = await get(id);
				if (task.status !== "running")
					throw new Error("This Director task is no longer running.");
				return write({
					...task,
					operations: [
						...task.operations,
						{ invocation, startedAt: Date.now() },
					],
					updatedAt: Date.now(),
				});
			}),
		afterTool: (
			id: string,
			invocation: EditorInvocation,
			receipt: EditorReceipt,
		) =>
			serial(async () => {
				const task = await get(id);
				return write({
					...task,
					operations: task.operations.map((op) =>
						op.invocation.id === invocation.id ? { ...op, receipt } : op,
					),
					updatedAt: Date.now(),
				});
			}),
	};
}
export type TaskStore = ReturnType<typeof createTaskStore>;

export async function runJournaledTool(
	store: TaskStore,
	taskId: string,
	call: EditorInvocation,
	signal: AbortSignal,
	dispatch: (
		call: EditorInvocation,
		signal?: AbortSignal,
	) => EditorReceipt | Promise<EditorReceipt>,
): Promise<EditorReceipt> {
	signal.throwIfAborted();
	const task = await store.get(taskId);
	if (task.status !== "running")
		throw new Error("This Director task is no longer running.");
	if (
		call.target.projectId !== task.projectId ||
		call.target.sceneId !== task.sceneId
	)
		throw new Error("The tool target does not match this task.");
	const previous = task.operations.find((op) => op.invocation.id === call.id);
	if (previous) {
		if (JSON.stringify(previous.invocation) !== JSON.stringify(call))
			throw new Error(
				"Tool invocation identity changed; nothing was repeated.",
			);
		if (!previous.receipt)
			throw new Error(
				"This operation has an unconfirmed earlier attempt. Inspect the project; it will not be repeated automatically.",
			);
		return previous.receipt;
	}
	// Persist intent before allowing a command to run; a crash in the gap remains unconfirmed.
	await store.beforeTool(taskId, call);
	signal.throwIfAborted();
	const receipt = await dispatch(call, signal);
	try {
		await store.afterTool(taskId, call, receipt);
	} catch {
		throw new Error(
			"An editor operation may have completed, but its result could not be saved. Inspect the project before retrying.",
		);
	}
	return receipt;
}

export function taskNotice(task: DirectorTask, active: boolean) {
	if (task.status === "running")
		return active
			? ""
			: "Unfinished task. Inspect the project; this task has not been restarted.";
	if (task.status === "stopped")
		return "Stopped. Any edits already completed remain in the project.";
	if (task.status === "interrupted")
		return "Interrupted. Inspect the project before starting a new task; nothing was restarted automatically.";
	if (task.status === "failed") {
		const writes = task.operations.filter(
			(op) => !isEditorReadTool(op.invocation.name),
		);
		const recovery = writes.some((op) => op.receipt && !op.receipt.error)
			? "An edit was already saved. Inspect the project before repeating this request."
			: writes.some((op) => !op.receipt)
				? "An operation is unconfirmed. Inspect the project; it will not be repeated automatically."
				: "The task has not been restarted automatically.";
		return `${task.error ?? "Task did not finish."} ${recovery}`;
	}
	return "";
}

export function taskActivity(task: DirectorTask, active: boolean) {
	if (task.toolCalls?.length) return task.toolCalls;
	return task.operations.map((op) => ({
		id: op.invocation.id,
		name: op.invocation.name,
		status: op.receipt
			? op.receipt.error
				? "failed"
				: "completed"
			: active
				? "pending"
				: "unconfirmed",
		source:
			op.invocation.name === "read_project"
				? ("live-editor" as const)
				: undefined,
	}));
}

export function taskHistory(tasks: DirectorTask[]) {
	return tasks.slice(-6).map((task) => ({
		question: task.question,
		answer: (
			task.answer ||
			`${taskNotice(task, false)} Recorded tool results: ${JSON.stringify(task.operations.map((op) => ({ name: op.invocation.name, status: op.receipt ? (op.receipt.error ? "failed" : "completed") : "unconfirmed", error: op.receipt?.error, ...(!isEditorReadTool(op.invocation.name) ? { result: op.receipt?.value } : {}) })))}`
		).slice(0, 4000),
	}));
}
