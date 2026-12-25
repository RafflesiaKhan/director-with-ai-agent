import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAddExtensionMedia } from "@/media/use-add-extension-media";
import type { MediaAssetData } from "@/services/storage/types";

/** Previews one sound at a time and adds sounds to the timeline. */
export function useSoundPlayer() {
	const [playingId, setPlayingId] = useState<string | null>(null);
	const [addingId, setAddingId] = useState<string | null>(null);
	const previewRef = useRef<HTMLAudioElement | null>(null);
	const addFiles = useAddExtensionMedia();

	useEffect(
		() => () => {
			const audio = previewRef.current;
			previewRef.current = null;
			audio?.pause();
		},
		[],
	);

	const stop = () => {
		const audio = previewRef.current;
		previewRef.current = null;
		audio?.pause();
		setPlayingId(null);
	};

	const toggle = (id: string, url: string) => {
		stop();
		if (playingId === id) return;

		const audio = new Audio(url);
		const finish = (failed: boolean) => {
			if (previewRef.current !== audio) return;
			stop();
			if (failed) toast.error("Could not play this sound.");
		};
		audio.onended = () => finish(false);
		audio.onerror = () => finish(true);
		previewRef.current = audio;
		setPlayingId(id);
		void audio.play().catch(() => finish(true));
	};

	const add = async (
		id: string,
		file: () => Promise<File>,
		source?: MediaAssetData["source"],
	) => {
		if (addingId) return;
		setAddingId(id);
		try {
			await addFiles(async () => [await file()], source);
			toast.success("Sound effect added to the timeline.");
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not add the sound effect.",
			);
		} finally {
			setAddingId(null);
		}
	};

	return { playingId, addingId, stop, toggle, add };
}

export type SoundPlayer = ReturnType<typeof useSoundPlayer>;
