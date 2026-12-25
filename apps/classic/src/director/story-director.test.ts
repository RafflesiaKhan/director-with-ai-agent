import { expect, mock, test } from "bun:test";
import { createDirectorRuntime } from "./story-director";
import type { SpecialistTask } from "./specialist-contract";
import { saveDraftVersion, activeDraft } from "@/production/project-draft";
import type { DraftInput } from "@/production/project-draft";

const proposal: DraftInput = {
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
	arc: "Find and share",
	notes: "Estimated timing",
	scenes: [
		{
			id: null,
			name: "Sharing",
			narration: "Popy shared an apple.",
			speaker: "narrator",
			visual: "Panda offers an apple to a rabbit.",
			setting: "Forest",
			characters: ["Popy", "Rabbit"],
			media: "still",
			motion: "gentle zoom",
			seconds: 4,
		},
	],
};
const project = {
	name: "Test",
	scene: "Main",
	playhead: 0,
	duration: 0,
	clipCount: 0,
	clips: [],
	assetCount: 0,
	assets: [],
};
const steps = [
	{ name: "load_skill", args: { id: "story-direction" } },
	{ name: "read_project", args: {} },
	{ name: "read_draft", args: {} },
	{ name: "submit_draft", args: proposal },
];
function fixture(provider: "openai" | "anthropic" = "openai", calls = steps) {
	const events: SpecialistTask[] = [];
	const payloads: Record<string, unknown>[] = [];
	const controller = new AbortController();
	let round = 0;
	const send = mock(async (payload: Record<string, unknown>) => {
		payloads.push(payload);
		const call = calls[round++];
		const text = JSON.stringify({
			answer: "Which age group should the story target?",
			clipIds: [],
		});
		return provider === "openai"
			? {
					output: call
						? [
								{
									type: "function_call",
									name: call.name,
									call_id: `child-${round}`,
									arguments: JSON.stringify(call.args),
								},
							]
						: [{ type: "message", content: [{ type: "output_text", text }] }],
				}
			: {
					content: call
						? [
								{
									type: "tool_use",
									name: call.name,
									id: `child-${round}`,
									input: call.args,
								},
							]
						: [{ type: "text", text }],
					stop_reason: call ? "tool_use" : "end_turn",
				};
	});
	const execute = mock(
		async (name: string, args: unknown): Promise<Record<string, unknown>> =>
			name === "read_draft"
				? { value: { draft: null } }
				: name === "save_draft"
					? {
							value: {
								draft: activeDraft(
									saveDraftVersion(undefined, args as DraftInput),
								),
							},
						}
					: { value: { project } },
	);
	const budget = { requests: 0, tools: 0, maxRequests: 12, maxTools: 20 };
	const runtime = createDirectorRuntime({
		provider,
		payload: { model: "test", input: [], messages: [] },
		project,
		context: {
			question: "Write a Popy story",
			history: [],
			brand: { series: "Popy" },
		},
		signal: controller.signal,
		budget,
		send,
		execute,
		report: (task) => events.push(structuredClone(task)),
	});
	return { runtime, execute, send, events, payloads, controller, budget };
}
for (const provider of ["openai", "anthropic"] as const)
	test(`${provider} specialist loads a real skill, uses its own scoped loop and lets only the parent save`, async () => {
		const f = fixture(provider);
		const result = await f.runtime.execute("delegate_story", {
			task: "Develop story and scenes",
		});
		expect(result.error).toBeUndefined();
		expect(f.execute.mock.calls.map((call) => call[0])).toEqual([
			"read_project",
			"read_draft",
			"save_draft",
		]);
		expect(f.events.at(-1)?.status).toBe("completed");
		expect(new Set(f.events.map((event) => event.id)).size).toBe(1);
		expect(f.events.at(-1)?.tools.map((tool) => tool.name)).toEqual(
			steps.map((step) => step.name),
		);
		const tools = f.payloads[0].tools as { name: string }[];
		expect(tools.map((tool) => tool.name)).toEqual([
			"read_series",
			"read_guideline",
			"read_draft",
			"read_project",
			"load_skill",
			"submit_draft",
		]);
		expect(JSON.stringify(f.payloads[1])).toContain("2.0–2.3");
		expect(f.runtime.validate("save_draft", proposal)).toBe(false);
		expect(f.budget.requests).toBe(5);
		const count = f.send.mock.calls.length;
		expect(
			(await f.runtime.execute("delegate_story", { task: "Repeat" })).error,
		).toContain("Only one");
		expect(f.send.mock.calls).toHaveLength(count);
	});
test("missing creative information returns the child's question without saving", async () => {
	const f = fixture("openai", []);
	const result = await f.runtime.execute("delegate_story", {
		task: "Make something",
	});
	expect(result).toMatchObject({
		needsInput: true,
		saved: false,
		question: "Which age group should the story target?",
	});
	expect(f.events.at(-1)?.status).toBe("needs-input");
	expect(f.execute).not.toHaveBeenCalled();
});
test("submission before skill/context reads cannot save", async () => {
	const f = fixture("openai", [{ name: "submit_draft", args: proposal }]);
	const result = await f.runtime.execute("delegate_story", { task: "Write" });
	expect(result.needsInput).toBe(true);
	expect(f.execute).not.toHaveBeenCalled();
	expect(f.events.at(-1)?.tools[0].status).toBe("failed");
});
test("child cannot access placement, direct saving or recursive delegation even if the model requests it", async () => {
	const calls = ["create_scenes", "save_draft", "delegate_story"].map(
		(name) => ({ name, args: {} }),
	);
	calls.push({
		name: "load_skill",
		args: { id: "asset-reuse" },
	} as (typeof calls)[number]);
	const f = fixture("openai", calls as typeof steps);
	await f.runtime.execute("delegate_story", { task: "Write" });
	expect(f.execute).not.toHaveBeenCalled();
	expect(JSON.stringify(f.payloads)).toContain(
		"Unknown or invalid tool for this agent scope",
	);
});
test("stale version at parent save is reported as failed without retry", async () => {
	const f = fixture();
	f.execute.mockImplementation(async (name) =>
		name === "read_draft"
			? { value: { draft: null } }
			: name === "save_draft"
				? { error: "draft version changed" }
				: { value: { project } },
	);
	expect(
		(await f.runtime.execute("delegate_story", { task: "Write" })).error,
	).toBe("draft version changed");
	expect(f.events.at(-1)?.status).toBe("failed");
	expect(
		f.execute.mock.calls.filter((call) => call[0] === "save_draft"),
	).toHaveLength(1);
});
test("Stop during the child model call prevents submission and parent saving", async () => {
	const f = fixture();
	f.send.mockImplementation(async () => {
		f.controller.abort();
		return { output: [] };
	});
	await expect(
		f.runtime.execute("delegate_story", { task: "Write" }),
	).rejects.toThrow();
	expect(f.execute).not.toHaveBeenCalled();
});
test("parent and child share the request budget", async () => {
	const f = fixture();
	f.budget.requests = f.budget.maxRequests;
	await expect(
		f.runtime.execute("delegate_story", { task: "Write" }),
	).rejects.toThrow("shared request limit");
	expect(f.send).not.toHaveBeenCalled();
	expect(f.execute).not.toHaveBeenCalled();
	expect(f.events.at(-1)?.status).toBe("failed");
});
test("skill discovery and loading expose the curated registry, not arbitrary files", async () => {
	const f = fixture();
	expect(await f.runtime.execute("list_skills", {})).toMatchObject({
		skills: [
			{ id: "story-direction", version: 2 },
			{ id: "asset-reuse", version: 1 },
			{ id: "style-library", version: 1 },
		],
	});
	expect(
		await f.runtime.execute("load_skill", { id: "asset-reuse" }),
	).toMatchObject({
		skill: {
			id: "asset-reuse",
			instructions: expect.stringContaining("search_project_media"),
		},
	});
	expect(f.runtime.validate("load_skill", { id: "../../file" })).toBe(false);
	await expect(
		f.runtime.execute("load_skill", { id: "../../file" }),
	).rejects.toThrow();
	expect(f.execute).not.toHaveBeenCalled();
});
