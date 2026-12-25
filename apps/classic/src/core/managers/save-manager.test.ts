import { expect, mock, test } from "bun:test";
import { SaveManager } from "./save-manager";
import type { EditorCore } from "@/core";
function fixture(save: () => Promise<void>) {
	const project = {
		saveCurrentProject: mock(save),
		getActiveOrNull: (): object | null => ({}),
		getIsLoading: () => false,
		getMigrationState: () => ({ isMigrating: false }),
	};
	const editor = {
		project,
		scenes: { subscribe: () => () => {} },
		timeline: { subscribe: () => () => {} },
	} as unknown as EditorCore;
	return { manager: new SaveManager(editor, { debounceMs: 60_000 }), project };
}
test("flush waits for an existing save and then saves changes queued during it", async () => {
	let release: () => void = () => {},
		calls = 0;
	const first = new Promise<void>((resolve) => {
		release = resolve;
	});
	const f = fixture(async () => {
		calls++;
		if (calls === 1) await first;
	});
	let done = false;
	const saving = f.manager.flush({ throwOnError: true });
	const flushing = f.manager.flush({ throwOnError: true }).then(() => {
		done = true;
	});
	await Promise.resolve();
	expect(done).toBe(false);
	expect(calls).toBe(1);
	release();
	await Promise.all([saving, flushing]);
	expect(calls).toBe(2);
	expect(f.manager.getIsDirty()).toBe(false);
	f.manager.stop();
});
test("a failed strict flush rejects and preserves dirty state", async () => {
	const f = fixture(async () => {
		throw new Error("disk full");
	});
	await expect(f.manager.flush({ throwOnError: true })).rejects.toThrow(
		"disk full",
	);
	expect(f.manager.getIsDirty()).toBe(true);
	expect(f.project.saveCurrentProject).toHaveBeenCalledTimes(1);
	f.manager.stop();
});
test("legacy non-strict flush does not throw, while retaining unsaved changes", async () => {
	const f = fixture(async () => {
		throw new Error("disk full");
	});
	await f.manager.flush();
	expect(f.manager.getIsDirty()).toBe(true);
	f.manager.stop();
});
test("strict flush refuses to confirm a project that cannot currently save", async () => {
	const f = fixture(async () => {});
	f.project.getIsLoading = () => true;
	await expect(f.manager.flush({ throwOnError: true })).rejects.toThrow(
		"cannot be saved",
	);
	expect(f.project.saveCurrentProject).not.toHaveBeenCalled();
	f.manager.stop();
});

test("a closed project skips background save and strict flush reports it without calling the throwing getter", async () => {
	const f = fixture(async () => {});
	f.project.getActiveOrNull = () => null;
	await f.manager.flush();
	await expect(f.manager.flush({ throwOnError: true })).rejects.toThrow(
		"cannot be saved",
	);
	expect(f.project.saveCurrentProject).not.toHaveBeenCalled();
	expect(f.manager.getIsDirty()).toBe(true);
	f.manager.stop();
});
