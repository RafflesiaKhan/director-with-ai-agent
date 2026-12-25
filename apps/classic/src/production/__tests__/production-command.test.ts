import { expect, test } from "bun:test";

test("production command restores previous draft, refuses cross-project undo, and permits rollback before execution", () => {
	// Isolate the Core stub: loading the real singleton needs browser WASM.
	const result = Bun.spawnSync(
		[
			process.execPath,
			"-e",
			`
 import { mock } from "bun:test";
 import { strict as assert } from "node:assert";
 let project = {metadata:{id:"p",updatedAt:new Date()},production:undefined};
 const editor = { project:{ getActive:()=>project, setActiveProject:({project:next})=>{project=next;} }, save:{markDirty:()=>{}} };
 mock.module("@/core",()=>({EditorCore:{getInstance:()=>editor}}));
 const { UpdateProductionCommand } = await import("./src/commands/project/update-production");
 const production={drafts:[],activeVersion:1,jobs:[]};
 const command=new UpdateProductionCommand(production);
 command.undo();
 command.execute();
 assert.deepEqual(project.production,production);
 command.undo();
 assert.equal(project.production,undefined);
 command.redo();
 assert.deepEqual(project.production,production);
 project={...project,metadata:{...project.metadata,id:"other"}};
 assert.throws(()=>command.undo(),/different project/);
 `,
		],
		{ cwd: process.cwd() },
	);
	expect(new TextDecoder().decode(result.stderr)).toBe("");
	expect(result.exitCode).toBe(0);
});
