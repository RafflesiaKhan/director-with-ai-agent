import { expect, mock, test } from "bun:test";
import {
	createTaskStore,
	runJournaledTool,
	taskHistory,
	taskNotice,
} from "./task-store";
function memory() {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => {
			data.set(key, value);
		},
		get length() {
			return data.size;
		},
		key: (index: number) => [...data.keys()][index] ?? null,
	};
}
const start = {
	question: "Create one scene",
	sceneId: "s",
	model: "Test",
	provider: "openai" as const,
	modelId: "test",
};
function invocation() {
	return {
		id: crypto.randomUUID(),
		name: "create_scenes",
		args: { scenes: [{ name: "Scene", seconds: 4, storySceneId: null }] },
		target: { projectId: "p", sceneId: "s", revision: "r1" },
	};
}
test("completed conversations survive a store reload and stay project-scoped", async () => {
	const disk = memory(),
		store = createTaskStore(disk, "p"),
		task = await store.start(start);
	await store.finish(task.id, "completed", {
		answer: "Created",
		toolCalls: [],
	});
	expect((await createTaskStore(disk, "p").list())[0].answer).toBe("Created");
	expect(await createTaskStore(disk, "other").list()).toEqual([]);
});
test("a restored completed operation returns its receipt without dispatching again", async () => {
	const disk = memory(),
		store = createTaskStore(disk, "p"),
		task = await store.start(start),
		call = invocation();
	const dispatch = mock(async () => ({
		target: call.target,
		value: { elementId: "actual-clip" },
	}));
	await runJournaledTool(
		store,
		task.id,
		call,
		new AbortController().signal,
		dispatch,
	);
	const result = await runJournaledTool(
		createTaskStore(disk, "p"),
		task.id,
		call,
		new AbortController().signal,
		dispatch,
	);
	expect(result.value).toEqual({ elementId: "actual-clip" });
	expect(dispatch).toHaveBeenCalledTimes(1);
});
test("unconfirmed operation intent cannot replay after reload", async () => {
	const disk = memory(),
		store = createTaskStore(disk, "p"),
		task = await store.start(start),
		call = invocation();
	await store.beforeTool(task.id, call);
	const dispatch = mock(async () => ({ target: call.target }));
	await expect(
		runJournaledTool(
			createTaskStore(disk, "p"),
			task.id,
			call,
			new AbortController().signal,
			dispatch,
		),
	).rejects.toThrow("unconfirmed");
	expect(dispatch).not.toHaveBeenCalled();
});
test("storage failure before execution prevents an edit", async () => {
	const disk = memory(),
		store = createTaskStore(disk, "p"),
		task = await store.start(start),
		call = invocation();
	disk.setItem = () => {
		throw new Error("quota");
	};
	const dispatch = mock(async () => ({ target: call.target }));
	await expect(
		runJournaledTool(
			store,
			task.id,
			call,
			new AbortController().signal,
			dispatch,
		),
	).rejects.toThrow("save task history");
	expect(dispatch).not.toHaveBeenCalled();
});
test("stopped tasks cannot execute new tools or later become completed", async () => {
	const store = createTaskStore(memory(), "p"),
		task = await store.start(start);
	await store.finish(task.id, "stopped");
	const call = invocation(),
		dispatch = mock(async () => ({ target: call.target }));
	await expect(
		runJournaledTool(
			store,
			task.id,
			call,
			new AbortController().signal,
			dispatch,
		),
	).rejects.toThrow("no longer running");
	expect(
		(await store.finish(task.id, "completed", { answer: "late answer" }))
			.status,
	).toBe("stopped");
	expect(dispatch).not.toHaveBeenCalled();
});
test("a receipt arriving after Stop is retained without resuming the task", async () => {
	const store = createTaskStore(memory(), "p"),
		task = await store.start(start),
		call = invocation();
	const dispatch = async () => {
		await store.finish(task.id, "stopped");
		return { target: call.target, value: { elementId: "already-created" } };
	};
	await runJournaledTool(
		store,
		task.id,
		call,
		new AbortController().signal,
		dispatch,
	);
	expect((await store.get(task.id)).status).toBe("stopped");
	expect((await store.get(task.id)).operations[0].receipt?.value).toEqual({
		elementId: "already-created",
	});
});
test("corrupt stored history is not silently replaced", async () => {
	const disk = memory(),
		store = createTaskStore(disk, "p"),
		task = await store.start(start);
	const key = [...disk.data.keys()][0];
	disk.data.set(key, "invalid-json");
	await expect(store.get(task.id)).rejects.toThrow();
	expect(disk.data.get(key)).toBe("invalid-json");
});

test("result-storage failure leaves a write-ahead record that cannot execute again", async () => {
	const disk = memory(),
		store = createTaskStore(disk, "p"),
		task = await store.start(start),
		call = invocation();
	const dispatch = mock(async () => {
		disk.setItem = () => {
			throw new Error("quota");
		};
		return { target: call.target, value: { elementId: "created" } };
	});
	await expect(
		runJournaledTool(
			store,
			task.id,
			call,
			new AbortController().signal,
			dispatch,
		),
	).rejects.toThrow("may have completed");
	await expect(
		runJournaledTool(
			store,
			task.id,
			call,
			new AbortController().signal,
			dispatch,
		),
	).rejects.toThrow("unconfirmed");
	expect(dispatch).toHaveBeenCalledTimes(1);
});
test("a mismatched project or scene cannot be journaled as this task's operation", async () => {
	const store = createTaskStore(memory(), "p"),
		task = await store.start(start),
		call = invocation();
	call.target.projectId = "other";
	const dispatch = mock(async () => ({ target: call.target }));
	await expect(
		runJournaledTool(
			store,
			task.id,
			call,
			new AbortController().signal,
			dispatch,
		),
	).rejects.toThrow("does not match");
	expect(dispatch).not.toHaveBeenCalled();
});

test("follow-up context includes stopped-task facts without treating pending writes as completed", async () => {
	const store = createTaskStore(memory(), "p"),
		task = await store.start(start),
		call = invocation();
	await store.beforeTool(task.id, call);
	await store.finish(task.id, "stopped");
	const history = taskHistory(await store.list());
	expect(history[0].answer).toContain("Stopped");
	expect(history[0].answer).toContain("unconfirmed");
	expect(history[0].answer).not.toContain('"status":"completed"');
});

test("interrupted reply after a confirmed edit tells the creator the edit was saved", async () => {
	const store = createTaskStore(memory(), "p"),
		task = await store.start(start),
		call = invocation();
	await runJournaledTool(
		store,
		task.id,
		call,
		new AbortController().signal,
		async () => ({ target: call.target, value: { elementId: "saved-clip" } }),
	);
	await store.finish(task.id, "failed", { error: "Connection interrupted." });
	expect(taskNotice(await store.get(task.id), false)).toContain(
		"An edit was already saved",
	);
});

test("specialist history survives reload and Stop prevents a late completion from resuming the child", async () => {
	const storage = memory(),
		store = createTaskStore(storage, "p"),
		task = await store.start(start);
	const child = {
		id: crypto.randomUUID(),
		role: "story-director" as const,
		skillId: "story-direction" as const,
		skillVersion: 1 as const,
		status: "running" as const,
		startedAt: Date.now(),
		tools: [],
	};
	await store.specialist(task.id, child);
	expect(
		(await createTaskStore(storage, "p").get(task.id)).specialists[0].id,
	).toBe(child.id);
	await store.finish(task.id, "stopped");
	await store.specialist(task.id, { ...child, status: "completed" });
	expect((await store.get(task.id)).specialists[0].status).toBe("stopped");
});
test("one parent cannot replace its specialist identity or revert a completed child to running", async () => {
	const store = createTaskStore(memory(), "p"),
		task = await store.start(start);
	const child = {
		id: crypto.randomUUID(),
		role: "story-director" as const,
		skillId: "story-direction" as const,
		skillVersion: 1 as const,
		status: "running" as const,
		startedAt: Date.now(),
		tools: [],
	};
	await store.specialist(task.id, child);
	await expect(
		store.specialist(task.id, { ...child, id: crypto.randomUUID() }),
	).rejects.toThrow("different specialist");
	await store.specialist(task.id, { ...child, status: "completed" });
	await store.specialist(task.id, child);
	expect((await store.get(task.id)).specialists[0].status).toBe("completed");
});

test("async journal intent reaches storage before dispatch, and a queued Stop survives the receipt", async () => {
	const disk = memory();
	let release: (() => void) | undefined;
	const storage = {
		...disk,
		keys: () => [...disk.data.keys()],
		setItem: async (key: string, value: string) => {
			if (release === undefined)
				await new Promise<void>((resolve) => {
					release = resolve;
				});
			disk.setItem(key, value);
		},
	};
	const store = createTaskStore(storage, "p");
	const starting = store.start(start);
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(disk.data.size).toBe(0);
	if (!release) throw new Error("Missing delayed write");
	release();
	const task = await starting;
	let written = false;
	storage.setItem = async (key, value) => {
		await Promise.resolve();
		disk.setItem(key, value);
		written = true;
	};
	const call = invocation();
	await runJournaledTool(
		store,
		task.id,
		call,
		new AbortController().signal,
		async () => {
			expect(written).toBe(true);
			const stopped = store.finish(task.id, "stopped");
			await stopped;
			return { target: call.target, value: { saved: true } };
		},
	);
	expect((await store.get(task.id)).status).toBe("stopped");
	expect((await store.get(task.id)).operations[0].receipt?.value).toEqual({
		saved: true,
	});
});

test("Stop during an awaited intent save prevents a later editor dispatch", async () => {
	const disk = memory(),
		store = createTaskStore(disk, "p"),
		task = await store.start(start);
	const signal = new AbortController();
	disk.setItem = async (key, value) => {
		signal.abort();
		disk.data.set(key, value);
	};
	const dispatch = mock(async () => ({ target: invocation().target }));
	await expect(
		runJournaledTool(store, task.id, invocation(), signal.signal, dispatch),
	).rejects.toThrow();
	expect(dispatch).not.toHaveBeenCalled();
});
test("Editor tasks use their own key and never mix with the Director's", async () => {
	const disk = memory(),
		director = createTaskStore(disk, "p"),
		editor = createTaskStore(disk, "p", "editor");
	const ask = await director.start(start);
	const edit = await editor.start(start);
	expect(disk.data.has(`opencut-director-task:v1:p:${ask.id}`)).toBe(true);
	expect(disk.data.has(`opencut-director-task:v1:p:editor:${edit.id}`)).toBe(
		true,
	);
	expect((await director.list()).map(({ id }) => id)).toEqual([ask.id]);
	expect((await editor.list()).map(({ id }) => id)).toEqual([edit.id]);
});
