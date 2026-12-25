import { expect, test } from "bun:test";
import { type AgentEvent, type AgentProvider, runAgent } from "./agent";

const tools = [
	{
		name: "write_file",
		description: "Write a file.",
		parameters: { type: "object" },
	},
];

function run(
	provider: AgentProvider,
	replies: unknown[],
	options: {
		runTool?: (name: string, args: unknown) => Promise<string>;
		maxRequests?: number;
		status?: number;
	} = {},
) {
	const sent: Record<string, unknown>[] = [];
	const events: AgentEvent[] = [];
	const fetchImpl = (async (_url: string, init: RequestInit) => {
		// Snapshot: the loop keeps appending to the same transcript array.
		sent.push(JSON.parse(init.body as string));
		return Response.json(replies[sent.length - 1] ?? {}, {
			status: options.status ?? 200,
		});
	}) as unknown as typeof fetch;
	const result = runAgent({
		provider,
		model: "test-model",
		effort: "low",
		key: "key",
		system: "system prompt",
		prompt: "make a clip",
		tools,
		runTool: options.runTool ?? (async () => "Wrote index.html"),
		signal: new AbortController().signal,
		onEvent: (event) => events.push(event),
		maxRequests: options.maxRequests,
		fetchImpl,
	});
	return { sent, events, result };
}

test("Anthropic: runs the requested tool and continues from its result", async () => {
	const toolUse = {
		type: "tool_use",
		id: "toolu_1",
		name: "write_file",
		input: { path: "index.html", content: "<html>" },
	};
	const thinking = { type: "thinking", thinking: "", signature: "sig" };
	const { sent, events, result } = run("anthropic", [
		{
			stop_reason: "tool_use",
			content: [thinking, { type: "text", text: "Writing." }, toolUse],
			usage: { input_tokens: 10, cache_read_input_tokens: 5, output_tokens: 4 },
		},
		{
			stop_reason: "end_turn",
			content: [{ type: "text", text: "Done." }],
			usage: { input_tokens: 20, output_tokens: 3 },
		},
	]);
	expect(await result).toEqual({
		text: "Done.",
		usage: { input: 35, output: 7, cacheRead: 5, cacheWrite: 0 },
		requests: 2,
	});
	expect(sent[0]).toMatchObject({
		model: "test-model",
		system: "system prompt",
		output_config: { effort: "low" },
		tools: [{ name: "write_file", input_schema: { type: "object" } }],
	});
	// The reply is replayed unchanged, then all results in one user message.
	expect((sent[1].messages as unknown[]).slice(1)).toEqual([
		{
			role: "assistant",
			content: [thinking, { type: "text", text: "Writing." }, toolUse],
		},
		{
			role: "user",
			content: [
				{
					type: "tool_result",
					tool_use_id: "toolu_1",
					content: "Wrote index.html",
				},
			],
		},
	]);
	expect(events).toContainEqual({
		type: "tool",
		name: "write_file",
		detail: "index.html",
		ok: true,
	});
	expect(events).toContainEqual({ type: "text", text: "Done." });
});

test("OpenAI: replays reasoning and returns function output by call id", async () => {
	const reasoning = { type: "reasoning", id: "rs_1", encrypted_content: "x" };
	const call = {
		type: "function_call",
		call_id: "call_1",
		name: "write_file",
		arguments: '{"path":"index.html","content":"<html>"}',
	};
	const seen: unknown[] = [];
	const { sent, result } = run(
		"openai",
		[
			{
				status: "completed",
				output: [reasoning, call],
				usage: { input_tokens: 10, output_tokens: 4 },
			},
			{
				status: "completed",
				output: [
					{
						type: "message",
						content: [{ type: "output_text", text: "Done." }],
					},
				],
				usage: { input_tokens: 20, output_tokens: 3 },
			},
		],
		{
			runTool: async (_name, args) => {
				seen.push(args);
				return "Error: bad file";
			},
		},
	);
	expect(await result).toMatchObject({
		text: "Done.",
		usage: { input: 30, output: 7 },
	});
	expect(seen).toEqual([{ path: "index.html", content: "<html>" }]);
	expect(sent[0]).toMatchObject({
		store: false,
		instructions: "system prompt",
		include: ["reasoning.encrypted_content"],
		reasoning: { effort: "low" },
		tools: [{ type: "function", name: "write_file", strict: true }],
	});
	expect((sent[1].input as unknown[]).slice(1)).toEqual([
		reasoning,
		call,
		{
			type: "function_call_output",
			call_id: "call_1",
			output: "Error: bad file",
		},
	]);
});

test("stops with a clear message at the step limit", async () => {
	const reply = {
		stop_reason: "tool_use",
		content: [{ type: "tool_use", id: "t", name: "write_file", input: {} }],
	};
	const { result, sent } = run("anthropic", [reply, reply], {
		maxRequests: 2,
	});
	await expect(result).rejects.toThrow("Stopped after 2 steps");
	expect(sent).toHaveLength(2);
});

test("reports provider failures and truncated replies", async () => {
	await expect(run("openai", [{}], { status: 401 }).result).rejects.toThrow(
		"OpenAI rejected the key",
	);
	const cut = { stop_reason: "max_tokens", content: [] };
	await expect(run("anthropic", [cut, cut]).result).rejects.toThrow(
		"ran out of room in one reply again",
	);
	await expect(
		run("xai", [{ status: "incomplete", output: [] }]).result,
	).rejects.toThrow("stopped early");
});

test("DeepSeek: sends the Anthropic format to DeepSeek's address, without cache_control", async () => {
	const calls: { url: string; body: Record<string, unknown> }[] = [];
	const fetchImpl = (async (url: string, init: RequestInit) => {
		calls.push({ url, body: JSON.parse(init.body as string) });
		return Response.json({
			stop_reason: "end_turn",
			content: [{ type: "text", text: "Done." }],
			usage: { input_tokens: 3, output_tokens: 2 },
		});
	}) as unknown as typeof fetch;
	const result = await runAgent({
		provider: "deepseek",
		model: "deepseek-flash",
		key: "key",
		system: "system prompt",
		prompt: "make a clip",
		tools,
		runTool: async () => "",
		signal: new AbortController().signal,
		onEvent: () => {},
		fetchImpl,
	});
	expect(result.text).toBe("Done.");
	expect(calls[0]?.url).toBe("https://api.deepseek.com/anthropic/v1/messages");
	expect(calls[0]?.body.system).toBe("system prompt");
	expect(calls[0]?.body.tools).toEqual([
		{
			name: "write_file",
			description: "Write a file.",
			input_schema: { type: "object" },
		},
	]);
	expect("cache_control" in (calls[0]?.body ?? {})).toBe(false);
});

test("Kimi: sends the Anthropic format to Moonshot with a Bearer key", async () => {
	const calls: { url: string; init: RequestInit }[] = [];
	const fetchImpl = (async (url: string, init: RequestInit) => {
		calls.push({ url, init });
		return Response.json({
			stop_reason: "end_turn",
			content: [{ type: "text", text: "Done." }],
			usage: { input_tokens: 3, output_tokens: 2 },
		});
	}) as unknown as typeof fetch;
	await runAgent({
		provider: "kimi",
		model: "kimi-k3.1-pro",
		key: "key",
		system: "system prompt",
		prompt: "make a clip",
		tools,
		runTool: async () => "",
		signal: new AbortController().signal,
		onEvent: () => {},
		fetchImpl,
	});
	expect(calls[0]?.url).toBe("https://api.moonshot.ai/anthropic/v1/messages");
	const headers = calls[0]?.init.headers as Record<string, string>;
	expect(headers.Authorization).toBe("Bearer key");
	expect(JSON.parse(calls[0]?.init.body as string).cache_control).toEqual({
		type: "ephemeral",
	});
});

function busyRun(responses: Response[]) {
	const waits: number[] = [];
	const events: AgentEvent[] = [];
	let call = 0;
	const result = runAgent({
		provider: "kimi",
		model: "kimi-k3.1-pro",
		key: "key",
		system: "system prompt",
		prompt: "make a clip",
		tools,
		runTool: async () => "",
		signal: new AbortController().signal,
		onEvent: (event) => events.push(event),
		fetchImpl: (async () => responses[call++]) as unknown as typeof fetch,
		wait: async (ms) => {
			waits.push(ms);
		},
	});
	return { result, waits, events, calls: () => call };
}

const done = () =>
	Response.json({
		stop_reason: "end_turn",
		content: [{ type: "text", text: "Done." }],
	});
const tooMany = (message: string, headers?: HeadersInit) =>
	Response.json({ error: { message } }, { status: 429, headers });

test("A busy provider is retried after a wait, using Retry-After when sent", async () => {
	const { result, waits, events, calls } = busyRun([
		tooMany("Organization-level TPM limit reached", { "Retry-After": "7" }),
		tooMany("Organization-level TPM limit reached"),
		done(),
	]);
	expect((await result).text).toBe("Done.");
	expect(calls()).toBe(3);
	expect(waits).toEqual([7000, 30_000]);
	expect(events.filter(({ type }) => type === "tool")).toHaveLength(2);
});

test("A run that stays busy fails with the provider's reason", async () => {
	const { result, waits } = busyRun(
		Array.from({ length: 4 }, () =>
			tooMany("Organization-level RPM limit reached"),
		),
	);
	await expect(result).rejects.toThrow(
		"after 3 retries: Organization-level RPM limit reached",
	);
	expect(waits).toHaveLength(3);
});

test("An empty balance is not retried", async () => {
	const { result, waits } = busyRun([
		tooMany("Account balance is insufficient or the account has been disabled"),
	]);
	await expect(result).rejects.toThrow("Account balance is insufficient");
	expect(waits).toHaveLength(0);
});

test("a cut-off reply is dropped and the model is asked once for smaller files", async () => {
	const cutTool = {
		type: "tool_use",
		id: "toolu_cut",
		name: "write_file",
		input: { path: "index.html" },
	};
	const { sent, events, result } = run("anthropic", [
		{ stop_reason: "max_tokens", content: [cutTool] },
		{ stop_reason: "end_turn", content: [{ type: "text", text: "Done." }] },
	]);
	expect((await result).text).toBe("Done.");
	// The second request has no cut-off reply; the note joins the first user turn.
	expect(sent[1]?.messages).toEqual([
		{
			role: "user",
			content: [
				{ type: "text", text: "make a clip" },
				{ type: "text", text: expect.stringContaining("cut off") },
			],
		},
	]);
	expect(events).toContainEqual(
		expect.objectContaining({ name: "reply_cut_off", ok: false }),
	);

	const openai = run("openai", [
		{
			status: "incomplete",
			incomplete_details: { reason: "max_output_tokens" },
			output: [],
		},
		{ status: "completed", output: [] },
	]);
	await openai.result;
	expect(openai.sent[1]?.input).toEqual([
		{ role: "user", content: "make a clip" },
		{ role: "user", content: expect.stringContaining("cut off") },
	]);
});
