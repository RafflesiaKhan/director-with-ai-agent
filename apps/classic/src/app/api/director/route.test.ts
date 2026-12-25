import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import * as agentLoop from "@/director/agent-loop";
import { directorModels, directorProviders } from "@/director/models";
import {
	createEditorRuntime,
	editorChatInstructions,
	editorInstructions,
} from "@/editing/editor-agent";
import { POST } from "./route";

const host = "127.0.0.1:3102";
const origin = `http://${host}`;
const keyNames = [
	"OPENAI_API_KEY",
	"ANTHROPIC_API_KEY",
	"XAI_API_KEY",
	"MOONSHOT_API_KEY",
] as const;
const originalKeys = keyNames.map((name) => process.env[name]);
let provider: ReturnType<typeof spyOn<typeof globalThis, "fetch">>;

const data = {
	provider: "openai",
	model: "gpt-6-luna",
	question: "What would you change here?",
	history: [],
	brand: {
		channel: "Clay Stories",
		series: "Tiny Makers",
		notes: "Warm colors and gentle narration.",
	},
	project: {
		name: "Episode 3",
		scene: "Intro",
		playhead: 4,
		duration: 10,
		clipCount: 1,
		clips: [
			{
				id: "intro",
				name: "Title",
				type: "text",
				track: "Text",
				start: 3,
				end: 6,
				selected: true,
				text: "Tiny Makers",
			},
		],
		assetCount: 0,
		assets: [],
	},
};

function request(payload: unknown, requestOrigin = origin) {
	return new Request(`${origin}/api/director`, {
		method: "POST",
		headers: {
			host,
			origin: requestOrigin,
			"content-type": "application/json",
		},
		body: JSON.stringify(payload),
	});
}

beforeEach(() => {
	for (const name of keyNames) process.env[name] = `mock-${name}`;
	provider = spyOn(globalThis, "fetch").mockResolvedValue(
		new Response(null, { status: 500 }),
	);
});

afterEach(() => {
	provider.mockRestore();
	keyNames.forEach((name, index) => {
		const value = originalKeys[index];
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	});
});

test("rejects other origins and reports an empty local key without calling OpenAI", async () => {
	expect((await POST(request(data, "http://127.0.0.1:3333"))).status).toBe(403);
	process.env.OPENAI_API_KEY = "";
	expect((await POST(request(data))).status).toBe(503);
	expect(provider).not.toHaveBeenCalled();
});

test("validates context, sends only defined fields, and returns only supplied clip IDs", async () => {
	expect((await POST(request({ ...data, question: "" }))).status).toBe(400);
	expect((await POST(request({ ...data, provider: "anthropic" }))).status).toBe(
		400,
	);
	expect(provider).not.toHaveBeenCalled();
	provider.mockResolvedValueOnce(
		Response.json({
			output: [
				{ type: "reasoning" },
				{
					type: "message",
					content: [
						{
							type: "output_text",
							text: JSON.stringify({
								answer: "Hold the title one second longer.",
								clipIds: ["intro", "fake", "intro"],
							}),
						},
					],
				},
			],
		}),
	);
	const response = await POST(
		request({ ...data, project: { ...data.project, privateFile: "not sent" } }),
	);
	expect(await response.json()).toEqual({
		answer: "Hold the title one second longer.",
		clipIds: ["intro"],
		toolCalls: [],
	});
	const [url, options] = provider.mock.calls[0];
	expect(url).toBe("https://api.openai.com/v1/responses");
	const sent = JSON.parse(String(options?.body));
	expect(sent.store).toBe(false);
	const { question, history, brand } = data;
	expect(JSON.parse(sent.input[1].content)).toEqual({
		question,
		history,
		brand,
	});
	expect(sent.model).toBe("gpt-6-luna");
});

test("sends the selected Anthropic model through Messages and returns usage", async () => {
	provider.mockResolvedValueOnce(
		Response.json({
			content: [
				{
					type: "text",
					text: JSON.stringify({
						answer: "Try a slower opening.",
						clipIds: [],
					}),
				},
			],
			usage: { input_tokens: 125, output_tokens: 30 },
		}),
	);
	const result = await POST(
		request({ ...data, provider: "anthropic", model: "claude-haiku-5-5" }),
	);
	expect(await result.json()).toEqual({
		answer: "Try a slower opening.",
		clipIds: [],
		usage: { input_tokens: 125, output_tokens: 30 },
		toolCalls: [],
	});
	const [url, options] = provider.mock.calls[0];
	const headers = new Headers(options?.headers);
	expect(url).toBe("https://api.anthropic.com/v1/messages");
	expect(headers.get("x-api-key")).toBe("mock-ANTHROPIC_API_KEY");
	expect(headers.get("authorization")).toBeNull();
	const sent = JSON.parse(String(options?.body));
	expect(sent.model).toBe("claude-haiku-5-5");
	expect(sent.output_config.format.type).toBe("json_schema");
});

test("sends the selected Grok model to xAI and reads Responses output", async () => {
	const grok = { ...data, provider: "xai", model: "grok-4.7" };
	process.env.XAI_API_KEY = "";
	const missing = await POST(request(grok));
	expect(missing.status).toBe(503);
	expect((await missing.json()).error).toContain("XAI_API_KEY");
	expect(provider).not.toHaveBeenCalled();
	process.env.XAI_API_KEY = "mock-XAI_API_KEY";
	provider.mockResolvedValueOnce(
		Response.json({
			output: [
				{
					type: "message",
					content: [
						{
							type: "output_text",
							text: JSON.stringify({
								answer: "Use the title.",
								clipIds: ["intro"],
							}),
						},
					],
				},
			],
			usage: { input_tokens: 75, output_tokens: 8 },
		}),
	);
	const result = await POST(request(grok));
	expect(await result.json()).toEqual({
		answer: "Use the title.",
		clipIds: ["intro"],
		usage: { input_tokens: 75, output_tokens: 8 },
	});
	const [url, options] = provider.mock.calls[0];
	expect(url).toBe("https://api.x.ai/v1/responses");
	expect(new Headers(options?.headers).get("authorization")).toBe(
		"Bearer mock-XAI_API_KEY",
	);
	expect(JSON.parse(String(options?.body)).model).toBe("grok-4.7");
});

test("each provider has five distinct models, DeepSeek two", () => {
	for (const provider of Object.keys(directorProviders)) {
		expect(
			directorModels.filter((model) => model.provider === provider),
		).toHaveLength(provider === "deepseek" ? 2 : 5);
	}
	expect(new Set(directorModels.map(({ id }) => id)).size).toBe(
		directorModels.length,
	);
});

test("Kimi uses Moonshot Chat Completions and normalizes usage", async () => {
	const kimi = { ...data, provider: "kimi", model: "kimi-k3.1-pro" };
	process.env.MOONSHOT_API_KEY = "";
	expect((await (await POST(request(kimi))).json()).error).toContain(
		"MOONSHOT_API_KEY",
	);
	expect(provider).not.toHaveBeenCalled();
	process.env.MOONSHOT_API_KEY = "mock-MOONSHOT_API_KEY";
	provider.mockResolvedValueOnce(
		Response.json({
			choices: [
				{
					message: {
						content: JSON.stringify({
							answer: "Hold the title.",
							clipIds: ["intro"],
						}),
					},
				},
			],
			usage: { prompt_tokens: 120, completion_tokens: 40 },
		}),
	);
	expect(await (await POST(request(kimi))).json()).toEqual({
		answer: "Hold the title.",
		clipIds: ["intro"],
		usage: { input_tokens: 120, output_tokens: 40 },
	});
	const [url, options] = provider.mock.calls[0];
	expect(url).toBe("https://api.moonshot.ai/v1/chat/completions");
	expect(new Headers(options?.headers).get("authorization")).toBe(
		"Bearer mock-MOONSHOT_API_KEY",
	);
	expect(JSON.parse(String(options?.body))).toMatchObject({
		model: kimi.model,
		response_format: { type: "json_object" },
	});
});

function openaiReply(answer = "The selected title is Tiny Makers.") {
	return Response.json({
		output: [
			{
				type: "message",
				content: [
					{
						type: "output_text",
						text: JSON.stringify({ answer, clipIds: ["intro"] }),
					},
				],
			},
		],
		usage: { input_tokens: 10, output_tokens: 4 },
	});
}
function openaiCall(name = "read_project", args = "{}", id = "call-1") {
	return Response.json({
		output: [
			{ type: "reasoning", id: "reason-1", encrypted_content: "opaque" },
			{ type: "function_call", call_id: id, name, arguments: args },
		],
		usage: { input_tokens: 20, output_tokens: 5 },
	});
}

test("OpenAI reads actual validated snapshot, replays reasoning and continues with summed usage", async () => {
	provider
		.mockResolvedValueOnce(openaiCall())
		.mockResolvedValueOnce(openaiReply());
	const result = await POST(request(data));
	expect(await result.json()).toEqual({
		answer: "The selected title is Tiny Makers.",
		clipIds: ["intro"],
		usage: { input_tokens: 30, output_tokens: 9 },
		toolCalls: [{ id: "call-1", name: "read_project", status: "completed" }],
	});
	expect(provider).toHaveBeenCalledTimes(2);
	const first = JSON.parse(String(provider.mock.calls[0][1]?.body));
	expect(first.tools[0]).toMatchObject({ name: "read_project", strict: true });
	expect(JSON.parse(first.input[1].content).project).toBeUndefined();
	const second = JSON.parse(String(provider.mock.calls[1][1]?.body));
	expect(second.input[2]).toMatchObject({
		type: "reasoning",
		encrypted_content: "opaque",
	});
	const observation = JSON.parse(second.input[4].output);
	expect(observation.project).toEqual(data.project);
	expect(observation.truncated).toEqual({ clips: false, assets: false });
	expect(second.input[4].call_id).toBe("call-1");
});

test("Anthropic continues with paired tool results before final answer", async () => {
	provider
		.mockResolvedValueOnce(
			Response.json({
				content: [
					{ type: "tool_use", id: "claude-1", name: "read_project", input: {} },
				],
				stop_reason: "tool_use",
				usage: { input_tokens: 8, output_tokens: 2 },
			}),
		)
		.mockResolvedValueOnce(
			Response.json({
				content: [
					{
						type: "text",
						text: JSON.stringify({ answer: "One title clip.", clipIds: [] }),
					},
				],
				stop_reason: "end_turn",
				usage: { input_tokens: 15, output_tokens: 3 },
			}),
		);
	const response = await POST(
		request({ ...data, provider: "anthropic", model: "claude-haiku-5-5" }),
	);
	expect(await response.json()).toMatchObject({
		answer: "One title clip.",
		usage: { input_tokens: 23, output_tokens: 5 },
		toolCalls: [{ id: "claude-1", status: "completed" }],
	});
	const second = JSON.parse(String(provider.mock.calls[1][1]?.body));
	expect(second.messages[1].role).toBe("assistant");
	expect(second.messages[2].content[0]).toMatchObject({
		type: "tool_result",
		tool_use_id: "claude-1",
		is_error: false,
	});
	expect(JSON.parse(second.messages[2].content[0].content).project).toEqual(
		data.project,
	);
});

for (const [name, args] of [
	["delete_project", "{}"],
	["read_project", '{"projectId":"other"}'],
	["read_project", "invalid"],
]) {
	test(`invalid tool call ${name} ${args} returns an error observation without project data`, async () => {
		provider
			.mockResolvedValueOnce(openaiCall(name, args))
			.mockResolvedValueOnce(openaiReply("I could not run that tool."));
		const response = await POST(request(data));
		expect((await response.json()).toolCalls[0].status).toBe("failed");
		const second = JSON.parse(String(provider.mock.calls[1][1]?.body));
		const observation = JSON.parse(second.input[4].output);
		expect(observation.error).toBeString();
		expect(observation.project).toBeUndefined();
	});
}

test("stops a repeating model at four requests without claiming completion", async () => {
	for (let n = 0; n < 4; n++)
		provider.mockResolvedValueOnce(
			openaiCall("read_project", "{}", `call-${n}`),
		);
	const response = await POST(request(data));
	expect(response.status).toBe(502);
	expect((await response.json()).error).toContain("tool limit");
	expect(provider).toHaveBeenCalledTimes(4);
});

test("rejects duplicate invocation IDs and truncated provider turns", async () => {
	provider
		.mockResolvedValueOnce(openaiCall())
		.mockResolvedValueOnce(openaiCall());
	expect((await POST(request(data))).status).toBe(502);
	expect(provider).toHaveBeenCalledTimes(2);
	provider.mockClear();
	provider.mockResolvedValueOnce(
		Response.json({
			status: "incomplete",
			output: [
				{
					type: "message",
					content: [
						{
							type: "output_text",
							text: JSON.stringify({ answer: "Incomplete", clipIds: [] }),
						},
					],
				},
			],
		}),
	);
	expect((await POST(request(data))).status).toBe(502);
	expect(provider).toHaveBeenCalledTimes(1);
});

test("an aborted request makes no provider calls", async () => {
	const pending = request(data);
	const controller = new AbortController();
	controller.abort();
	const response = await POST(
		new Request(pending, { signal: controller.signal }),
	);
	expect(response.status).toBe(502);
	expect(provider).not.toHaveBeenCalled();
});

test("provider failure during continuation is surfaced without automatic retry", async () => {
	provider
		.mockResolvedValueOnce(openaiCall())
		.mockResolvedValueOnce(new Response(null, { status: 429 }));
	const response = await POST(request(data));
	expect(response.status).toBe(502);
	expect((await response.json()).error).toContain("quota");
	expect(provider).toHaveBeenCalledTimes(2);
});

test("caps a single batch of tool calls before returning any observation", async () => {
	provider.mockResolvedValueOnce(
		Response.json({
			output: Array.from({ length: 9 }, (_, i) => ({
				type: "function_call",
				call_id: `batch-${i}`,
				name: "read_project",
				arguments: "{}",
			})),
		}),
	);
	const response = await POST(request(data));
	expect(response.status).toBe(502);
	expect((await response.json()).error).toContain("tool limit");
	expect(provider).toHaveBeenCalledTimes(1);
});

test("cancellation after a provider response prevents tool continuation", async () => {
	const controller = new AbortController();
	provider.mockImplementationOnce(
		Object.assign(
			async () => {
				controller.abort();
				return openaiCall();
			},
			{ preconnect: fetch.preconnect },
		),
	);
	const response = await POST(
		new Request(request(data), { signal: controller.signal }),
	);
	expect(response.status).toBe(502);
	expect(provider).toHaveBeenCalledTimes(1);
});

test("omits partial usage totals when a provider omits usage on one round", async () => {
	provider
		.mockResolvedValueOnce(
			Response.json({
				output: [
					{
						type: "function_call",
						call_id: "missing-usage",
						name: "read_project",
						arguments: "{}",
					},
				],
			}),
		)
		.mockResolvedValueOnce(openaiReply());
	const response = await POST(request(data));
	const result = await response.json();
	expect(result.toolCalls[0].status).toBe("completed");
	expect(result.usage).toBeUndefined();
});

test("browser route delegates to a scoped child, streams its identity, saves through the parent and totals both loops' usage", async () => {
	const draft = {
		expectedVersion: null,
		brief: {
			topic: "Sharing",
			audience: "children",
			intent: "story",
			targetSeconds: 4,
			language: "English",
			ratio: "16:9",
			audioMode: "narrator",
		},
		arc: "Share",
		notes: "Estimates",
		scenes: [
			{
				id: null,
				name: "Share",
				narration: "Popy shared an apple.",
				speaker: "narrator",
				visual: "Panda shares an apple.",
				setting: "Forest",
				characters: ["Popy"],
				media: "still",
				motion: "slow zoom",
				seconds: 4,
			},
		],
	};
	const childSteps = [
		{ name: "load_skill", args: { id: "story-direction" } },
		{ name: "read_project", args: {} },
		{ name: "read_draft", args: {} },
		{ name: "submit_draft", args: draft },
	];
	let parentRound = 0,
		childRound = 0;
	provider.mockImplementation(
		Object.assign(
			async (
				_url: Parameters<typeof fetch>[0],
				init?: Parameters<typeof fetch>[1],
			) => {
				const payload = JSON.parse(String(init?.body));
				const child = String(payload.input[0].content).startsWith(
					"You are Story Director",
				);
				const step = child
					? childSteps[childRound++]
					: parentRound++ === 0
						? {
								name: "delegate_story",
								args: { task: "Write the requested story" },
							}
						: undefined;
				const output = step
					? [
							{
								type: "function_call",
								call_id: `${child ? "child" : "parent"}-${child ? childRound : parentRound}`,
								name: step.name,
								arguments: JSON.stringify(step.args),
							},
						]
					: [
							{
								type: "message",
								content: [
									{
										type: "output_text",
										text: JSON.stringify({
											answer: child
												? "Draft proposed."
												: "Draft saved, no clips placed.",
											clipIds: [],
										}),
									},
								],
							},
						];
				return Response.json({
					output,
					usage: { input_tokens: 10, output_tokens: 2 },
				});
			},
			{ preconnect: fetch.preconnect },
		),
	);
	const target = { projectId: "p", sceneId: "s", revision: "r1" };
	const response = await POST(
		new Request(`${origin}/api/director`, {
			method: "POST",
			headers: { host, origin, "Content-Type": "application/json" },
			body: JSON.stringify({
				...data,
				question: "Write and save a short story",
				bridge: target,
			}),
		}),
	);
	const reader = response.body?.getReader();
	if (!reader) throw new Error("Missing stream");
	const decoder = new TextDecoder();
	let buffer = "";
	const tools: string[] = [],
		children: Record<string, unknown>[] = [],
		replies: Record<string, unknown>[] = [];
	while (true) {
		const { done, value } = await reader.read();
		buffer += decoder.decode(value, { stream: !done });
		while (buffer.includes("\n")) {
			const end = buffer.indexOf("\n"),
				event = JSON.parse(buffer.slice(0, end));
			buffer = buffer.slice(end + 1);
			if (event.type === "specialist") children.push(event.task);
			if (event.type === "reply") replies.push(event.data);
			if (event.type === "tool_request") {
				tools.push(event.invocation.name);
				const receipt = {
					target: {
						...event.invocation.target,
						...(event.invocation.name === "save_draft"
							? { revision: "r2" }
							: {}),
					},
					value:
						event.invocation.name === "read_draft"
							? { draft: null }
							: event.invocation.name === "save_draft"
								? { saved: true }
								: { project: data.project },
				};
				const ack = await POST(
					new Request(`${origin}/api/director`, {
						method: "POST",
						headers: { host, origin, "Content-Type": "application/json" },
						body: JSON.stringify({
							type: "director_tool_result",
							token: event.token,
							receipt,
						}),
					}),
				);
				expect(ack.status).toBe(200);
			}
		}
		if (done) break;
	}
	expect(tools).toEqual(["read_project", "read_draft", "save_draft"]);
	expect(children[0].status).toBe("running");
	expect(children.at(-1)?.status).toBe("completed");
	expect(new Set(children.map((task) => task.id)).size).toBe(1);
	expect(replies[0]).toMatchObject({
		answer: "Draft saved, no clips placed.",
		usage: { input_tokens: 70, output_tokens: 14 },
	});
	expect(provider).toHaveBeenCalledTimes(7);
});

test("an editor request uses the editor instructions", async () => {
	provider.mockResolvedValueOnce(openaiReply("Plan saved for review."));
	const response = await POST(
		request({
			...data,
			role: "editor",
			bridge: { projectId: "p", sceneId: "s", revision: "r1" },
		}),
	);
	const events = (await response.text())
		.trim()
		.split("\n")
		.map((line) => JSON.parse(line));
	expect(events.at(-1)).toMatchObject({
		type: "reply",
		data: { answer: "Plan saved for review." },
	});
	const sent = JSON.parse(String(provider.mock.calls[0][1]?.body));
	expect(sent.input[0].content).toBe(editorInstructions);
	expect(JSON.parse(sent.input[1].content).role).toBeUndefined();
	expect(sent.tools.map((tool: { name: string }) => tool.name).sort()).toEqual(
		createEditorRuntime({ execute: async () => ({}) })
			.tools.map((tool) => tool.name)
			.sort(),
	);
});

test("a non-tool editor request gets the Editor's chat instructions", async () => {
	provider.mockResolvedValueOnce(openaiReply("Punch in on scene two."));
	await POST(
		request({ ...data, provider: "xai", model: "grok-4.7", role: "editor" }),
	);
	const sent = JSON.parse(String(provider.mock.calls[0][1]?.body));
	expect(sent.input[0].content).toBe(editorChatInstructions);
	expect(sent.tools).toBeUndefined();
});

test("an editor turn gets 180 s end to end; the Director keeps 60 s", async () => {
	const limits = spyOn(AbortSignal, "timeout");
	try {
		const bridge = { projectId: "p", sceneId: "s", revision: "r1" };
		provider.mockResolvedValueOnce(openaiReply("Plan saved."));
		await (await POST(request({ ...data, role: "editor", bridge }))).text();
		expect(limits.mock.calls.length).toBeGreaterThan(1);
		expect(limits.mock.calls.every(([ms]) => ms === 180_000)).toBe(true);
		limits.mockClear();
		provider.mockResolvedValueOnce(openaiReply("Done."));
		await (await POST(request({ ...data, bridge }))).text();
		expect(limits.mock.calls.length).toBeGreaterThan(1);
		expect(limits.mock.calls.every(([ms]) => ms === 60_000)).toBe(true);
	} finally {
		limits.mockRestore();
	}
});

test("errors name the Editor in an editor turn and the Director otherwise", async () => {
	const grok = { ...data, provider: "xai", model: "grok-4.7" };
	const timedOut = () =>
		provider.mockRejectedValueOnce(new DOMException("late", "TimeoutError"));
	timedOut();
	expect(
		(await (await POST(request({ ...grok, role: "editor" }))).json()).error,
	).toBe("The Editor timed out. Try a shorter question.");
	timedOut();
	expect((await (await POST(request(grok))).json()).error).toBe(
		"The Director timed out. Try a shorter question.",
	);
	provider.mockRejectedValueOnce(new Error("socket"));
	expect(
		(await (await POST(request({ ...grok, role: "editor" }))).json()).error,
	).toStartWith("The Editor could not read a response from");
	provider.mockResolvedValueOnce(Response.json({ output: [] }));
	expect(
		(await (await POST(request({ ...grok, role: "editor" }))).json()).error,
	).toContain("returned no Editor answer");
	provider.mockResolvedValueOnce(
		Response.json({
			output: Array.from({ length: 9 }, (_, i) => ({
				type: "function_call",
				call_id: `batch-${i}`,
				name: "read_project",
				arguments: "{}",
			})),
		}),
	);
	expect(
		(await (await POST(request({ ...data, role: "editor" }))).json()).error,
	).toStartWith("Editor reached its tool limit");
});

test("an editor turn with tools gets 12 rounds and 20 tools; the Director keeps the defaults", async () => {
	const loop = spyOn(agentLoop, "runDirectorAgent");
	try {
		const bridge = { projectId: "p", sceneId: "s", revision: "r1" };
		provider.mockResolvedValueOnce(openaiReply("Plan saved."));
		await (await POST(request({ ...data, role: "editor", bridge }))).text();
		expect(loop.mock.calls[0][0]).toMatchObject({
			rounds: 12,
			toolLimit: 20,
			budget: { maxRequests: 12, maxTools: 20 },
		});
		provider.mockResolvedValueOnce(openaiReply("Done."));
		await (await POST(request({ ...data, bridge }))).text();
		expect(loop.mock.calls[1][0].rounds).toBeUndefined();
		expect(loop.mock.calls[1][0].toolLimit).toBeUndefined();
	} finally {
		loop.mockRestore();
	}
});
