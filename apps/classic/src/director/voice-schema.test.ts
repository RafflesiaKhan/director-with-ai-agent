import { expect, test } from "bun:test";
import { editorTools } from "./editor-tool-contract";

test("save_scene_speech offers both performance kinds without oneOf (strict tool calling)", () => {
	const tool = editorTools.find((item) => item.name === "save_scene_speech");
	const schema = JSON.stringify(tool?.parameters);
	expect(schema).not.toContain('"oneOf"');
	expect(schema).toContain('"anyOf"');
	expect(schema).toContain('"const":"elevenlabs"');
});
