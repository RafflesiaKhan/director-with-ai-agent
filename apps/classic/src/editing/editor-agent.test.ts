import { expect, mock, test } from "bun:test";
import { createDirectorRuntime } from "@/director/story-director";
import {
	createEditorRuntime,
	editorChatInstructions,
	editorInstructions,
} from "./editor-agent";
import { editingRules } from "./skills/editing-rules";

const execute = () =>
	mock(
		async (
			_name: string,
			_args: unknown,
		): Promise<Record<string, unknown>> => ({
			value: { saved: true },
		}),
	);

test("the editor runtime exposes exactly its nine tools", async () => {
	const inner = execute();
	const runtime = createEditorRuntime({ execute: inner });
	expect(runtime.tools.map((tool) => tool.name).sort()).toEqual(
		[
			"read_project",
			"read_draft",
			"read_edit_style",
			"learn_edit_style",
			"search_sfx",
			"search_music",
			"save_edit_plan",
			"list_skills",
			"load_skill",
		].sort(),
	);
	for (const name of [
		"delegate_story",
		"save_draft",
		"place_draft",
		"import_from_link",
	])
		expect(runtime.validate(name, {})).toBe(false);
	expect((await runtime.execute("save_draft", {})).error).toBeString();
	const plan = {
		version: 1,
		note: null,
		replaceScenes: null,
		styleId: null,
		edits: [],
	};
	expect(runtime.validate("save_edit_plan", plan)).toBe(true);
	expect(await runtime.execute("save_edit_plan", plan)).toEqual({
		value: { saved: true },
	});
	expect(inner.mock.calls).toEqual([["save_edit_plan", plan]]);
});

test("instructions, skill and save tool say captions and music are whole-video edits", () => {
	const rule =
		"aptions and music are one edit each for the whole video, with no sceneId.";
	const save = createEditorRuntime({ execute: execute() }).tools.find(
		(tool) => tool.name === "save_edit_plan",
	);
	for (const text of [
		editorInstructions,
		editingRules.instructions,
		save?.description,
	]) {
		expect(text).toContain(rule);
		expect(text).toContain("exactly as search_sfx returns them");
		expect(text).toContain(
			"To change only captions or music, send replaceScenes: [] with just those edits.",
		);
	}
});

test("the chat-only Editor suggests edits and never claims a saved plan", () => {
	expect(editorChatInstructions).toContain(
		"cannot save an edit plan without an OpenAI or Anthropic model",
	);
	expect(editorChatInstructions).not.toContain("what the plan does");
	expect(editorInstructions).toContain("what the plan does in each scene");
});

test("load_skill returns editing-rules", async () => {
	const inner = execute();
	const runtime = createEditorRuntime({ execute: inner });
	expect(await runtime.execute("list_skills", {})).toEqual({
		skills: [
			{
				id: "editing-rules",
				version: 1,
				name: "Editing Rules",
				description: expect.any(String),
			},
		],
	});
	// Plain values only: Bun's toMatchObject with an asymmetric matcher writes the
	// matcher into the received object, here the shared editingRules.
	const { skill } = (await runtime.execute("load_skill", {
		id: "editing-rules",
	})) as { skill: typeof editingRules };
	expect(skill.id).toBe("editing-rules");
	expect(skill.version).toBe(1);
	expect(skill.instructions).toContain("save_edit_plan");
	expect(
		runtime.tools.find((tool) => tool.name === "load_skill")?.parameters,
	).toMatchObject({ properties: { id: { enum: ["editing-rules"] } } });
	expect(runtime.validate("load_skill", { id: "story-direction" })).toBe(false);
	expect(
		(await runtime.execute("load_skill", { id: "story-direction" })).error,
	).toBeString();
	expect(inner).not.toHaveBeenCalled();
});

test("the director runtime cannot call save_edit_plan", async () => {
	const inner = execute();
	const runtime = createDirectorRuntime({
		provider: "openai",
		payload: {},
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
		context: { question: "Edit it", history: [], brand: {} },
		signal: new AbortController().signal,
		budget: { requests: 0, tools: 0, maxRequests: 12, maxTools: 20 },
		send: async () => ({}),
		execute: inner,
		report: () => {},
	});
	const names = runtime.tools.map((tool) => tool.name);
	expect(names).not.toContain("save_edit_plan");
	expect(names).not.toContain("read_edit_style");
	const plan = {
		version: 1,
		note: null,
		replaceScenes: null,
		styleId: null,
		edits: [],
	};
	expect(runtime.validate("save_edit_plan", plan)).toBe(false);
	expect(runtime.validate("read_edit_style", {})).toBe(false);
	expect((await runtime.execute("save_edit_plan", plan)).error).toBeString();
	expect(inner).not.toHaveBeenCalled();
});
