import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { humanPerspectiveGuideline } from "./seeds";
import { readGuideline, saveGuideline } from "./store";

let directory: string;
beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), "opencut-guidelines-test-"));
	process.env.OPENCUT_WORKSPACE_DIR = directory;
});
afterEach(async () => {
	delete process.env.OPENCUT_WORKSPACE_DIR;
	await rm(directory, { recursive: true, force: true });
});

test("ready saves advance the pinned revision and stale saves conflict", async () => {
	const first = await saveGuideline(
		"human-perspective",
		humanPerspectiveGuideline,
		"missing",
	);
	expect(first.guideline.revision).toBe(1);
	const loaded = await readGuideline("human-perspective");
	if (!loaded) throw new Error("missing saved guideline");
	const second = await saveGuideline(
		"human-perspective",
		{ ...loaded.guideline, status: "ready" },
		loaded.storageRevision,
	);
	expect(second.guideline.revision).toBe(2);
	await expect(
		saveGuideline(
			"human-perspective",
			humanPerspectiveGuideline,
			loaded.storageRevision,
		),
	).rejects.toThrow("changed");
});

test("draft working copies support revision zero and ready revisions stay immutable", async () => {
	const draft = await saveGuideline(
		"stickman-test",
		{
			...humanPerspectiveGuideline,
			id: "stickman-test",
			status: "draft",
			revision: 0,
		},
		"missing",
	);
	expect(draft.guideline.revision).toBe(0);
	const ready = await saveGuideline(
		"stickman-test",
		{ ...draft.guideline, status: "ready" },
		draft.storageRevision,
	);
	expect(ready.guideline.revision).toBe(1);
	const revision = await readGuideline("stickman-test", 1);
	expect(revision?.guideline.status).toBe("ready");
	const edited = await saveGuideline(
		"stickman-test",
		{
			...ready.guideline,
			status: "draft",
			identity: { ...ready.guideline.identity, channelName: "Edited" },
		},
		ready.storageRevision,
	);
	expect(edited.guideline.revision).toBe(1);
	expect(
		(await readGuideline("stickman-test", 1))?.guideline.identity.channelName,
	).toBe("HumanPerspective");
});

test("an unsaved bundled seed answers for its own ready revision", async () => {
	expect(
		(await readGuideline("human-perspective", 1))?.guideline.identity
			.channelName,
	).toBe("HumanPerspective");
	expect(await readGuideline("human-perspective", 2)).toBeNull();
});
