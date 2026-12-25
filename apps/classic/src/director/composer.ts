export function handleComposerKeyDown(
	event: Pick<
		KeyboardEvent,
		| "key"
		| "shiftKey"
		| "ctrlKey"
		| "metaKey"
		| "altKey"
		| "repeat"
		| "preventDefault"
	> & {
		nativeEvent: Pick<KeyboardEvent, "isComposing" | "keyCode">;
		currentTarget: { form: Pick<HTMLFormElement, "requestSubmit"> | null };
	},
) {
	if (
		event.key !== "Enter" ||
		event.shiftKey ||
		event.ctrlKey ||
		event.metaKey ||
		event.altKey
	)
		return;
	event.preventDefault();
	// Enter may confirm an IME candidate rather than send a message.
	if (
		event.nativeEvent.isComposing ||
		event.nativeEvent.keyCode === 229 ||
		event.repeat
	)
		return;
	event.currentTarget.form?.requestSubmit();
}
