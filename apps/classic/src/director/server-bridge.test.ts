import { expect, test } from "bun:test";
import { acceptEditorResult, streamEditorTurn } from "./server-bridge";
const target = { projectId: "p", sceneId: "s", revision: "r1" };
const decoder = new TextDecoder();

test("pairs one-time acknowledgements with browser invocations and advances revision", async () => {
	const response = streamEditorTurn(
		new Request("http://localhost"),
		target,
		async (execute) => {
			const created = await execute("read_project", {
				scenes: [{ name: "Scene", seconds: 4, storySceneId: null }],
			});
			const inspected = await execute("read_project", {});
			return Response.json({ created, inspected });
		},
	);
	if (!response.body) throw new Error("Missing stream");
	const reader = response.body.getReader();
	const first = JSON.parse(decoder.decode((await reader.read()).value));
	expect(first.type).toBe("tool_request");
	expect(first.invocation.target).toEqual(target);
	const body = {
		type: "director_tool_result",
		token: first.token,
		receipt: {
			target: { ...target, revision: "r2" },
			value: { created: ["clip-1"] },
		},
	};
	expect(acceptEditorResult(body).status).toBe(200);
	expect(acceptEditorResult(body).status).toBe(409);
	const second = JSON.parse(decoder.decode((await reader.read()).value));
	expect(second.invocation.target.revision).toBe("r2");
	acceptEditorResult({
		...body,
		token: second.token,
		receipt: { target: { ...target, revision: "r2" }, value: { clipCount: 1 } },
	});
	const final = JSON.parse(decoder.decode((await reader.read()).value));
	expect(final.type).toBe("reply");
	expect(final.data.inspected.value.clipCount).toBe(1);
	await reader.cancel();
});
test("a conflict blocks all subsequent tools in the same turn", async () => {
	const response = streamEditorTurn(
		new Request("http://localhost"),
		target,
		async (execute) => {
			const first = await execute("read_project", {});
			const second = await execute("create_scenes", {});
			return Response.json({ first, second });
		},
	);
	if (!response.body) throw new Error("Missing stream");
	const reader = response.body.getReader();
	const event = JSON.parse(decoder.decode((await reader.read()).value));
	acceptEditorResult({
		type: "director_tool_result",
		token: event.token,
		receipt: { target, error: "Timeline changed" },
	});
	const final = JSON.parse(decoder.decode((await reader.read()).value));
	expect(final.type).toBe("reply");
	expect(final.data.first.error).toContain("Timeline changed");
	expect(final.data.second.error).toContain("This turn stopped after: Timeline changed");
	await reader.cancel();
});
test("unknown and malformed acknowledgements are rejected", () => {
	expect(
		acceptEditorResult({
			type: "director_tool_result",
			token: crypto.randomUUID(),
			receipt: { target },
		}).status,
	).toBe(409);
	expect(acceptEditorResult({}).status).toBe(400);
});

test("disconnect expires pending operation without accepting a late result", async () => {
	const abort = new AbortController();
	const response = streamEditorTurn(
		new Request("http://localhost", { signal: abort.signal }),
		target,
		async (execute) => {
			await execute("read_project", {});
			return Response.json({ answer: "done" });
		},
	);
	if (!response.body) throw new Error("Missing stream");
	const reader = response.body.getReader();
	const event = JSON.parse(decoder.decode((await reader.read()).value));
	abort.abort();
	expect((await reader.read()).done).toBe(true);
	expect(
		acceptEditorResult({
			type: "director_tool_result",
			token: event.token,
			receipt: { target, value: {} },
		}).status,
	).toBe(409);
});

test("one turn cannot repeat creation after a successful edit", async () => {
	const response = streamEditorTurn(
		new Request("http://localhost"),
		target,
		async (execute) => {
			await execute("read_project", {});
			await execute("create_scenes", {
				scenes: [{ name: "Scene", seconds: 4, storySceneId: null }],
			});
			const repeated = await execute("create_scenes", {
				scenes: [{ name: "Scene", seconds: 4, storySceneId: null }],
			});
			return Response.json(repeated);
		},
	);
	if (!response.body) throw new Error("Missing stream");
	const reader = response.body.getReader();
	const read = JSON.parse(decoder.decode((await reader.read()).value));
	acceptEditorResult({
		type: "director_tool_result",
		token: read.token,
		receipt: { target, value: { clipCount: 0 } },
	});
	const create = JSON.parse(decoder.decode((await reader.read()).value));
	acceptEditorResult({
		type: "director_tool_result",
		token: create.token,
		receipt: {
			target: { ...target, revision: "r2" },
			value: { created: ["clip"] },
		},
	});
	const final = JSON.parse(decoder.decode((await reader.read()).value));
	expect(final.type).toBe("reply");
	expect(final.data.error).toContain("already completed");
	await reader.cancel();
});

test("extension discovery is read-only and does not consume the edit allowance", async () => {
	const response = streamEditorTurn(
		new Request("http://localhost"),
		target,
		async (execute) => {
			await execute("list_capabilities", {});
			await execute("read_project", {});
			await execute("search_stickers", { query: "Ireland", category: "flags" });
			await execute("search_sfx", { query: "whoosh", category: "" });
			await execute("search_music", {
				provider: "openverse",
				query: "calm",
				page: 1,
			});
			const inserted = await execute("add_sticker", {
				stickerId: "flags:IE",
				startSeconds: 0,
				seconds: 4,
			});
			return Response.json(inserted);
		},
	);
	if (!response.body) throw new Error("Missing stream");
	const reader = response.body.getReader();
	for (const name of [
		"list_capabilities",
		"read_project",
		"search_stickers",
		"search_sfx",
		"search_music",
		"add_sticker",
	]) {
		const event = JSON.parse(decoder.decode((await reader.read()).value));
		expect(event.type).toBe("tool_request");
		expect(event.invocation.name).toBe(name);
		acceptEditorResult({
			type: "director_tool_result",
			token: event.token,
			receipt: { target, value: { elementId: "sticker-1" } },
		});
	}
	const final = JSON.parse(decoder.decode((await reader.read()).value));
	expect(final.data.value.elementId).toBe("sticker-1");
	await reader.cancel();
});

test("cancelling the response body cleans pending acknowledgements without closing twice", async () => {
	let finished: () => void = () => {};
	const stopped = new Promise<void>((resolve) => {
		finished = resolve;
	});
	const response = streamEditorTurn(
		new Request("http://localhost"),
		target,
		async (execute) => {
			try {
				await execute("read_project", {});
				return Response.json({ answer: "done" });
			} finally {
				finished();
			}
		},
	);
	if (!response.body) throw new Error("Missing stream");
	const reader = response.body.getReader();
	const event = JSON.parse(decoder.decode((await reader.read()).value));
	await reader.cancel();
	await stopped;
	expect(
		acceptEditorResult({
			type: "director_tool_result",
			token: event.token,
			receipt: { target, value: {} },
		}).status,
	).toBe(409);
});

async function planSaveTurn(
	work: (
		execute: (name: string, args: unknown) => Promise<Record<string, unknown>>,
	) => Promise<unknown>,
) {
	const response = streamEditorTurn(
		new Request("http://localhost"),
		target,
		async (execute) => Response.json(await work(execute)),
	);
	if (!response.body) throw new Error("Missing stream");
	const reader = response.body.getReader();
	const dispatched: string[] = [];
	let buffer = "";
	let revision = 1;
	while (true) {
		const { done, value } = await reader.read();
		buffer += decoder.decode(value, { stream: !done });
		while (buffer.includes("\n")) {
			const end = buffer.indexOf("\n");
			const event = JSON.parse(buffer.slice(0, end));
			buffer = buffer.slice(end + 1);
			if (event.type === "reply") {
				await reader.cancel();
				return { dispatched, reply: event.data };
			}
			dispatched.push(event.invocation.name);
			if (event.invocation.name !== "read_project") revision++;
			acceptEditorResult({
				type: "director_tool_result",
				token: event.token,
				receipt: {
					target: { ...target, revision: `r${revision}` },
					value: { ok: true },
				},
			});
		}
		if (done) throw new Error("Stream ended without a reply");
	}
}

test("the edit plan can be saved up to three times in one turn", async () => {
	const { dispatched, reply } = await planSaveTurn(async (execute) => {
		await execute("read_project", {});
		const saves = [];
		for (let n = 0; n < 4; n++) saves.push(await execute("save_edit_plan", {}));
		return saves;
	});
	expect(dispatched).toEqual([
		"read_project",
		"save_edit_plan",
		"save_edit_plan",
		"save_edit_plan",
	]);
	expect(reply.slice(0, 3)).toEqual([
		{ value: { ok: true } },
		{ value: { ok: true } },
		{ value: { ok: true } },
	]);
	expect(reply[3]).toEqual({
		error:
			"The edit plan was already saved 3 times in this turn. Ask the creator before saving again.",
	});
});

test("saving the edit plan still needs a read and keeps the one-mutation rule", async () => {
	const unread = await planSaveTurn(async (execute) => [
		await execute("save_edit_plan", {}),
	]);
	expect(unread.dispatched).toEqual([]);
	expect(unread.reply[0].error).toContain("Read the live project");
	const { dispatched, reply } = await planSaveTurn(async (execute) => {
		await execute("read_project", {});
		await execute("save_edit_plan", {});
		return execute("create_scenes", {});
	});
	expect(dispatched).toEqual(["read_project", "save_edit_plan"]);
	expect(reply.error).toContain("already completed");
});

test("a failed Editor turn names the Editor", async () => {
	const response = streamEditorTurn(
		new Request("http://localhost"),
		target,
		async () => {
			throw new Error("boom");
		},
		{ timeoutMs: 180_000, name: "Editor" },
	);
	const reply = JSON.parse((await response.text()).trim());
	expect(reply.data.error).toStartWith("The Editor's connection failed.");
});
