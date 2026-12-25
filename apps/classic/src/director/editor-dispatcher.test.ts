import { expect, mock, test } from "bun:test";
import { createEditorDispatcher } from "./editor-dispatcher";
import type { EditorInvocation } from "./editor-tool-contract";
function fixture() {
	let revision = "v1";
	const target = () => ({ projectId: "p1", sceneId: "s1", revision });
	const create = mock(() => {
		revision = "v2";
		return { created: [{ elementId: "clip-1", seconds: 4 }] };
	});
	const undo = mock(() => {
		revision = "v3";
		return { undone: true };
	});
	const read = mock(() => ({ clipCount: 0 }));
	const extension = mock(async () => ({ items: [] }));
	const dispatch = createEditorDispatcher({
		target,
		create,
		read,
		undo,
		extension,
	});
	const invocation = (
		name = "create_scenes",
		args: unknown = {
			scenes: [{ name: "Scene 1", seconds: 4, storySceneId: null }],
		},
	): EditorInvocation => ({
		id: crypto.randomUUID(),
		name,
		args,
		target: target(),
	});
	return {
		create,
		undo,
		read,
		extension,
		dispatch,
		invocation,
		target,
		change: () => {
			revision = "manual-edit";
		},
	};
}
test("creates exactly once and returns actual timing and updated revision on replay", async () => {
	const f = fixture(),
		call = f.invocation(),
		first = await f.dispatch(call);
	expect(first.value).toEqual({
		created: [{ elementId: "clip-1", seconds: 4 }],
	});
	expect(first.target.revision).toBe("v2");
	expect(await f.dispatch(call)).toEqual(first);
	expect(f.create).toHaveBeenCalledTimes(1);
	expect((await f.dispatch({ ...call, args: { scenes: [] } })).error).toContain(
		"reused",
	);
});
test("manual edits block stale reads and mutations instead of silently rebasing", async () => {
	const f = fixture(),
		call = f.invocation();
	f.change();
	expect((await f.dispatch(call)).error).toContain("timeline changed");
	expect(f.create).not.toHaveBeenCalled();
});
test("changed project or scene cannot receive an edit", async () => {
	for (const target of [{ projectId: "other" }, { sceneId: "other" }]) {
		const f = fixture(),
			call = f.invocation();
		expect(
			(await f.dispatch({ ...call, target: { ...call.target, ...target } }))
				.error,
		).toContain("project or scene changed");
		expect(f.create).not.toHaveBeenCalled();
	}
});
for (const seconds of [0, -1, 601, NaN])
	test(`invalid duration ${seconds} cannot mutate`, async () => {
		const f = fixture();
		expect(
			(
				await f.dispatch(
					f.invocation("create_scenes", {
						scenes: [{ name: "Scene", seconds, storySceneId: null }],
					}),
				)
			).error,
		).toContain("invalid");
		expect(f.create).not.toHaveBeenCalled();
	});
test("unknown tools and excess scene batches cannot mutate", async () => {
	const f = fixture();
	expect((await f.dispatch(f.invocation("constructor", {}))).error).toContain(
		"Unknown",
	);
	expect(
		(
			await f.dispatch(
				f.invocation("create_scenes", {
					scenes: Array.from({ length: 41 }, () => ({
						name: "Scene",
						seconds: 4,
						storySceneId: null,
					})),
				}),
			)
		).error,
	).toContain("invalid");
	expect(f.create).not.toHaveBeenCalled();
});
test("explicit undo is dispatched once and replay does not undo again", async () => {
	const f = fixture();
	await f.dispatch(f.invocation());
	const undo = f.invocation("undo_last_edit", {});
	expect((await f.dispatch(undo)).value).toEqual({ undone: true });
	await f.dispatch(undo);
	expect(f.undo).toHaveBeenCalledTimes(1);
});
test("host failure is reported, cached, and never retried by a replay", async () => {
	const f = fixture();
	f.create.mockImplementationOnce(() => {
		throw new Error("rollback complete");
	});
	const call = f.invocation();
	expect((await f.dispatch(call)).error).toBe("rollback complete");
	await f.dispatch(call);
	expect(f.create).toHaveBeenCalledTimes(1);
});
test("concurrent duplicate extension requests share one pending result", async () => {
	const f = fixture(),
		call = f.invocation("search_stickers", {
			query: "Ireland",
			category: "flags",
		});
	const [one, two] = await Promise.all([f.dispatch(call), f.dispatch(call)]);
	expect(one).toEqual(two);
	expect(f.extension).toHaveBeenCalledTimes(1);
});
test("invalid sticker timing cannot reach the extension", async () => {
	const f = fixture();
	expect(
		(
			await f.dispatch(
				f.invocation("add_sticker", {
					stickerId: "flags:IE",
					startSeconds: -2,
					seconds: 4,
				}),
			)
		).error,
	).toContain("invalid");
	expect(f.extension).not.toHaveBeenCalled();
});
