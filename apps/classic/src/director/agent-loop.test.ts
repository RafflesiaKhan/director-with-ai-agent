import { expect, mock, test } from "bun:test";
import { runDirectorAgent } from "./agent-loop";

for (const provider of ["openai", "anthropic"] as const)
	test(`${provider} reads, creates, inspects and reports actual tool results`, async () => {
		const tool = (name: string, args: unknown, id: string) =>
			provider === "openai"
				? {
						output: [
							{
								type: "function_call",
								name,
								arguments: JSON.stringify(args),
								call_id: id,
							},
						],
					}
				: {
						content: [{ type: "tool_use", name, input: args, id }],
						stop_reason: "tool_use",
					};
		const answer = JSON.stringify({
			answer: "Created a four-second placeholder.",
			clipIds: ["real-id"],
		});
		const final =
			provider === "openai"
				? {
						output: [
							{
								type: "message",
								content: [{ type: "output_text", text: answer }],
							},
						],
					}
				: {
						content: [{ type: "text", text: answer }],
						stop_reason: "end_turn",
					};
		const responses = [
			tool("read_project", {}, "r1"),
			tool(
				"create_scenes",
				{ scenes: [{ name: "Scene 1", seconds: 4, storySceneId: null }] },
				"c1",
			),
			tool("read_project", {}, "r2"),
			final,
		];
		const payloads: Record<string, unknown>[] = [];
		const send = async (body: Record<string, unknown>) => {
			payloads.push(JSON.parse(JSON.stringify(body)));
			return responses.shift();
		};
		const execute = mock(async (name: string) => ({
			value:
				name === "create_scenes"
					? { created: [{ elementId: "real-id", seconds: 4 }] }
					: { project: { clipCount: 1, duration: 4 } },
		}));
		const result = await runDirectorAgent({
			provider,
			payload: {
				messages: [
					{ role: "user", content: "Create one empty scene for four seconds" },
				],
				input: [
					{ role: "user", content: "Create one empty scene for four seconds" },
				],
			},
			project: {
				name: "Test",
				scene: "Main",
				playhead: 0,
				duration: 0,
				clipCount: 0,
				clips: [],
				assetCount: 0,
				assets: [],
			},
			signal: new AbortController().signal,
			send,
			execute,
		});
		expect(execute.mock.calls.map((call) => call[0])).toEqual([
			"read_project",
			"create_scenes",
			"read_project",
		]);
		expect(result.toolCalls.map((call) => call.status)).toEqual([
			"completed",
			"completed",
			"completed",
		]);
		expect(JSON.stringify(payloads[2])).toContain("real-id");
		expect(payloads).toHaveLength(4);
	});

for (const workflow of ["stickers", "draft"] as const)
	for (const provider of ["openai", "anthropic"] as const)
		test(`${provider} can run the ${workflow} placement workflow and inspect in one task`, async () => {
			const steps =
				workflow === "draft"
					? [
							{ name: "read_project", args: {} },
							{ name: "read_draft", args: {} },
							{ name: "place_draft", args: { version: 2 } },
							{ name: "read_draft", args: {} },
							{ name: "read_project", args: {} },
						]
					: [
							{ name: "read_project", args: {} },
							{ name: "list_capabilities", args: {} },
							{
								name: "search_stickers",
								args: { query: "Ireland", category: "flags" },
							},
							{
								name: "add_sticker",
								args: { stickerId: "flags:IE", startSeconds: 0, seconds: 4 },
							},
							{ name: "read_project", args: {} },
						];
			let round = 0;
			const send = async () => {
				const step = steps[round++];
				if (step)
					return provider === "openai"
						? {
								output: [
									{
										type: "function_call",
										call_id: `call-${round}`,
										name: step.name,
										arguments: JSON.stringify(step.args),
									},
								],
							}
						: {
								content: [
									{
										type: "tool_use",
										id: `call-${round}`,
										name: step.name,
										input: step.args,
									},
								],
								stop_reason: "tool_use",
							};
				const text = JSON.stringify({
					answer:
						workflow === "draft"
							? "Placed the saved draft."
							: "Added the Ireland flag.",
					clipIds: ["sticker-1"],
				});
				return provider === "openai"
					? {
							output: [
								{ type: "message", content: [{ type: "output_text", text }] },
							],
						}
					: { content: [{ type: "text", text }], stop_reason: "end_turn" };
			};
			const names: string[] = [];
			const execute = async (name: string) => {
				names.push(name);
				return { value: { elementId: "sticker-1" } };
			};
			const result = await runDirectorAgent({
				provider,
				payload: { messages: [], input: [] },
				project: {
					name: "Test",
					scene: "Main",
					playhead: 0,
					duration: 0,
					clipCount: 0,
					clips: [],
					assetCount: 0,
					assets: [],
				},
				signal: new AbortController().signal,
				send,
				execute,
			});
			expect(names).toEqual(steps.map((step) => step.name));
			expect(result.toolCalls).toHaveLength(5);
			expect(round).toBe(6);
		});
