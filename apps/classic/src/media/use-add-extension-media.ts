import { useEditor } from "@/editor/use-editor";
import type { MediaAsset } from "@/media/types";
import { addExtensionMedia } from "./add-extension-media";

export { addExtensionMedia } from "./add-extension-media";

export function useAddExtensionMedia() {
	const editor = useEditor();
	return (
		input: File[] | (() => Promise<File[]>),
		source?: MediaAsset["source"],
	) => addExtensionMedia(editor, input, source);
}
