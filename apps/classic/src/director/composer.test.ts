import { expect, mock, test } from "bun:test";
import { handleComposerKeyDown } from "./composer";

function event(
	overrides: Partial<Parameters<typeof handleComposerKeyDown>[0]> = {},
) {
	return {
		key: "Enter",
		shiftKey: false,
		ctrlKey: false,
		metaKey: false,
		altKey: false,
		repeat: false,
		nativeEvent: { isComposing: false, keyCode: 13 },
		preventDefault: mock(() => {}),
		currentTarget: {
			form: { requestSubmit: mock(() => {}) },
		},
		...overrides,
	};
}

test("Enter submits through form validation", () => {
	const input = event();
	handleComposerKeyDown(input);
	expect(input.preventDefault).toHaveBeenCalledTimes(1);
	expect(input.currentTarget.form?.requestSubmit).toHaveBeenCalledTimes(1);
});
for (const overrides of [
	{ shiftKey: true },
	{ ctrlKey: true },
	{ metaKey: true },
	{ altKey: true },
	{ key: "a" },
]) {
	test(`preserves newline and shortcuts ${JSON.stringify(overrides)}`, () => {
		const input = event(overrides);
		handleComposerKeyDown(input);
		expect(input.preventDefault).not.toHaveBeenCalled();
		expect(input.currentTarget.form?.requestSubmit).not.toHaveBeenCalled();
	});
}
for (const overrides of [
	{ repeat: true },
	{ nativeEvent: { isComposing: true, keyCode: 13 } },
	{ nativeEvent: { isComposing: false, keyCode: 229 } },
]) {
	test("composition and held Enter cannot send", () => {
		const input = event(overrides);
		handleComposerKeyDown(input);
		expect(input.currentTarget.form?.requestSubmit).not.toHaveBeenCalled();
	});
}
