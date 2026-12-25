import { afterEach, expect, mock, spyOn, test } from "bun:test";
import { readDirectorStream, requestDirectorTurn } from "./client-bridge";
const encoder = new TextEncoder();
let fetchSpy: ReturnType<typeof spyOn<typeof globalThis, "fetch">> | undefined;
afterEach(() => {
	fetchSpy?.mockRestore();
});
function response(text: string) {
	return new Response(
		new ReadableStream({
			start(controller) {
				for (let i = 0; i < text.length; i += 7)
					controller.enqueue(encoder.encode(text.slice(i, i + 7)));
				controller.close();
			},
		}),
	);
}
test("handles fragmented JSON lines and preserves the final reply", async () => {
	const data = { answer: "Done", clipIds: [] };
	expect(
		await readDirectorStream(
			response(`${JSON.stringify({ type: "reply", status: 200, data })}\n`),
			new AbortController().signal,
			() => {
				throw new Error("Unexpected tool");
			},
			() => {},
		),
	).toEqual(data);
});
test("executes the invocation and posts a one-time acknowledgement before reading final reply", async () => {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		Response.json({ accepted: true }),
	);
	const target = { projectId: "p", sceneId: "s", revision: "r" };
	const invocation = {
		id: crypto.randomUUID(),
		name: "read_project",
		args: {},
		target,
	};
	const token = crypto.randomUUID();
	const text = [
		{ type: "tool_request", token, invocation },
		{ type: "reply", status: 200, data: { answer: "One clip" } },
	]
		.map((item) => `${JSON.stringify(item)}\n`)
		.join("");
	const seen: string[] = [];
	await readDirectorStream(
		response(text),
		new AbortController().signal,
		(call) => {
			expect(call).toEqual(invocation);
			return { target, value: { clipCount: 1 } };
		},
		(name) => seen.push(name),
	);
	expect(seen).toEqual(["read_project"]);
	const body = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
	expect(body).toEqual({
		type: "director_tool_result",
		token,
		receipt: { target, value: { clipCount: 1 } },
	});
});
test("a dropped stream cannot claim completion", async () => {
	await expect(
		readDirectorStream(
			response(""),
			new AbortController().signal,
			() => {
				throw new Error("unexpected");
			},
			() => {},
		),
	).rejects.toThrow("disconnected");
});
test("failed acknowledgement warns against blindly repeating an edit", async () => {
	fetchSpy = spyOn(globalThis, "fetch").mockResolvedValue(
		new Response(null, { status: 409 }),
	);
	const target = { projectId: "p", sceneId: "s", revision: "r" };
	const text = `${JSON.stringify({
		type: "tool_request",
		token: crypto.randomUUID(),
		invocation: {
			id: crypto.randomUUID(),
			name: "create_scenes",
			args: { scenes: [] },
			target,
		},
	})}\n`;
	await expect(
		readDirectorStream(
			response(text),
			new AbortController().signal,
			() => ({ target, value: { created: ["clip"] } }),
			() => {},
		),
	).rejects.toThrow("may already have completed");
});

test("Stop cancels a waiting stream without waiting for the next model event", async () => {
	const controller = new AbortController();
	let cancelled = false;
	const response = new Response(
		new ReadableStream({
			cancel() {
				cancelled = true;
			},
		}),
	);
	const reading = readDirectorStream(
		response,
		controller.signal,
		() => {
			throw new Error("No tools should run");
		},
		() => {},
	);
	controller.abort();
	await expect(reading).rejects.toThrow();
	expect(cancelled).toBe(true);
});

test("specialist events update activity/history without being dispatched as editor tools", async () => {
	const child = {
		id: crypto.randomUUID(),
		role: "story-director",
		skillId: "story-direction",
		skillVersion: 1,
		status: "running",
		startedAt: Date.now(),
		tools: [],
	};
	const events = [
		{ type: "specialist", task: child },
		{ type: "reply", status: 200, data: { answer: "Ready", clipIds: [] } },
	];
	const response = new Response(
		`${events.map((event) => JSON.stringify(event)).join("\n")}\n`,
	);
	const dispatch = mock(async () => {
		throw new Error("Unexpected edit");
	});
	const activity = mock(() => {}),
		record = mock(() => {});
	await readDirectorStream(
		response,
		new AbortController().signal,
		dispatch,
		activity,
		record,
	);
	expect(record).toHaveBeenCalledWith(child);
	expect(activity).toHaveBeenCalledWith("story_director");
	expect(dispatch).not.toHaveBeenCalled();
});
test("an Editor stream names the Editor when it drops", async () => {
	await expect(
		readDirectorStream(
			response(""),
			new AbortController().signal,
			() => {
				throw new Error("unexpected");
			},
			() => {},
			undefined,
			"Editor",
		),
	).rejects.toThrow("Editor disconnected before confirming completion.");
});

test("a hosted Editor turn sends separate model requests and dispatches tools in the browser", async () => {
	const target = { projectId: "p", sceneId: "s", revision: "r1" };
	const output = (item: object) =>
		Response.json({
			output: [item],
			usage: { input_tokens: 100, output_tokens: 20 },
		});
	fetchSpy = spyOn(globalThis, "fetch")
		.mockResolvedValueOnce(
			output({
				type: "function_call",
				name: "read_project",
				arguments: "{}",
				call_id: "read",
			}),
		)
		.mockResolvedValueOnce(
			output({
				type: "message",
				content: [
					{
						type: "output_text",
						text: JSON.stringify({ answer: "Ready to plan.", clipIds: [] }),
					},
				],
			}),
		);
	const dispatch = mock(async () => ({
		target,
		value: { project: { clipCount: 0 } },
	}));
	const data = await requestDirectorTurn(
		{
			provider: "openai",
			model: "gpt-6-luna",
			role: "editor",
			question: "Read the project before planning.",
			bridge: target,
			history: [],
			brand: { channel: "", series: "", notes: "" },
			project: {
				name: "Trial",
				scene: "Main",
				playhead: 0,
				duration: 0,
				clipCount: 0,
				clips: [],
				assetCount: 0,
				assets: [],
			},
		},
		new AbortController().signal,
		dispatch,
		() => {},
		() => {},
		"Editor",
	);
	expect(data).toMatchObject({
		answer: "Ready to plan.",
		usage: { input_tokens: 200, output_tokens: 40 },
	});
	expect(dispatch).toHaveBeenCalledTimes(1);
	expect(fetchSpy.mock.calls.map(([url]) => url)).toEqual([
		"/api/director/provider?provider=openai",
		"/api/director/provider?provider=openai",
	]);
	expect(String(fetchSpy.mock.calls[1][1]?.body)).toContain(
		"function_call_output",
	);
});
