import { expect, test } from "bun:test";
import { editorCapabilities, listEditorCapabilities } from "./capabilities";
import { editorTools } from "./editor-tool-contract";
test("capability catalog describes every editor section and only names implemented tools", () => {
	expect(Object.keys(editorCapabilities)).toHaveLength(18);
	const tools = new Set(editorTools.map((tool) => tool.name));
	for (const capability of Object.values(editorCapabilities))
		for (const tool of capability.agentTools)
			expect(tools.has(tool)).toBe(true);
	expect(Object.keys(editorCapabilities)).not.toContain("murf-voiceover");
	expect(editorCapabilities.elevenlabs.status).toBe("adapter-pending");
	expect(editorCapabilities.hyperframes.agentTools).toEqual([]);
	expect(editorCapabilities.production.agentTools).toContain("read_draft");
	expect(editorCapabilities.stickers.status).toBe("agent-ready");
	expect(editorCapabilities.voice.status).toBe("adapter-pending");
	expect(editorCapabilities["ai-image"].status).toBe("adapter-pending");
	expect(
		listEditorCapabilities().extensions.find((item) => item.id === "stickers")
			?.agentTools,
	).toContain("add_sticker");
});
