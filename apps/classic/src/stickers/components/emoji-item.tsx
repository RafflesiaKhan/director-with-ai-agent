"use client";

import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { useEditor } from "@/editor/use-editor";
import { addExtensionMedia } from "@/media/add-extension-media";
import { librarySource } from "@/openfilm-library/catalogue";
import { createEmojiFile, EMOJI_SCALE, getEmoji } from "../providers/emoji";
import { useStickersStore } from "../stickers-store";
import type { StickerItem } from "../types";

export function EmojiItem({ item }: { item: StickerItem }) {
	const editor = useEditor();
	const { addToRecentStickers } = useStickersStore();
	const [adding, setAdding] = useState(false);
	const [failed, setFailed] = useState(false);
	async function add() {
		setAdding(true);
		try {
			await addExtensionMedia(
				editor,
				async () => [await createEmojiFile(item.id)],
				librarySource(await getEmoji(item.id)),
				{ overlayScale: EMOJI_SCALE },
			);
			addToRecentStickers({ stickerId: item.id });
			toast.success(`${item.name} added to the timeline.`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not add the emoji.",
			);
		} finally {
			setAdding(false);
		}
	}
	return (
		<Button
			variant="ghost"
			className="relative aspect-square h-auto w-full rounded-xl border p-2"
			aria-label={`Add ${item.name} to timeline`}
			title={item.name}
			disabled={adding}
			onClick={() => void add()}
		>
			{failed ? (
				<span className="text-xs text-wrap text-muted-foreground">
					{item.name}
				</span>
			) : (
				<Image
					src={item.previewUrl}
					alt=""
					width={64}
					height={64}
					unoptimized
					loading="lazy"
					className="size-full object-contain"
					onError={() => setFailed(true)}
				/>
			)}
			{adding && <Spinner className="absolute size-5" />}
		</Button>
	);
}
