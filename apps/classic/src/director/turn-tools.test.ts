import { describe, expect, test } from "bun:test";
import type { EditorInvocation, EditorReceipt } from "./editor-tool-contract";
import { createTurnExecutor } from "./turn-tools";

const target = { projectId: "p1", sceneId: "s1", revision: "r1" };

describe("createTurnExecutor", () => {
	test("calls after a failed edit repeat why the turn stopped", async () => {
		const invoke = async (call: EditorInvocation): Promise<EditorReceipt> =>
			call.name === "read_project"
				? { target, value: {} }
				: { target, error: "Shot 2 is a card and needs card text." };
		const execute = createTurnExecutor(
			target,
			new AbortController().signal,
			invoke,
		);
		await execute("read_project", {});
		expect(await execute("save_shot_list", {})).toEqual({
			error: "Shot 2 is a card and needs card text.",
		});
		const later = await execute("read_project", {});
		expect(String(later.error)).toContain(
			"Shot 2 is a card and needs card text.",
		);
	});
});
