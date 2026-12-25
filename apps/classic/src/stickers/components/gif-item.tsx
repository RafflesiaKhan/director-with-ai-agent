"use client";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { useAddExtensionMedia } from "@/media/use-add-extension-media";
import { createGifVideoFile, getLoadedGif } from "../providers/gifs";
import { useStickersStore } from "../stickers-store";
import type { StickerItem } from "../types";

export function GifItem({ item }: { item: StickerItem }) {
	const addFiles = useAddExtensionMedia();
	const { addToRecentStickers } = useStickersStore();
	const [open, setOpen] = useState(false);
	const [adding, setAdding] = useState(false);
	const [failed, setFailed] = useState(false);
	const slug = item.id.replace(/^gifs:/, "");
	async function add() {
		setAdding(true);
		try {
			await addFiles(async () => [await createGifVideoFile(item.id)], {
				provider: "KLIPY",
				assetId: slug,
				url: `https://klipy.com/gifs/${slug}`,
				license: "KLIPY API terms",
				licenseUrl: "https://docs.klipy.com/attribution",
			});
			addToRecentStickers({ stickerId: item.id });
			setOpen(false);
			toast.success(`${item.name} added to the timeline`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not add the GIF.",
			);
		} finally {
			setAdding(false);
		}
	}
	let large = item.previewUrl;
	try {
		large = getLoadedGif(item.id).largePreviewUrl;
	} catch {
		/* Recent items fall back to the small preview. */
	}
	return (
		<div className="min-w-0">
			<Button
				variant="ghost"
				className="aspect-square h-auto w-full overflow-hidden rounded-xl bg-muted p-0 hover:opacity-90"
				aria-label={`Preview GIF ${item.name}`}
				onClick={() => setOpen(true)}
			>
				{failed ? (
					<span className="text-xs">Preview unavailable</span>
				) : (
					// biome-ignore lint/performance/noImgElement: animated WebP previews must not be optimized into stills
					<img
						src={item.previewUrl}
						alt={item.name}
						loading="lazy"
						className="size-full object-cover"
						onError={() => setFailed(true)}
					/>
				)}
			</Button>
			<p
				className="mt-1 truncate text-center text-xs text-muted-foreground"
				title={item.name}
			>
				{item.name}
			</p>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-lg">
					<DialogHeader>
						<DialogTitle>{item.name}</DialogTitle>
						<DialogDescription>
							From KLIPY. Added as a short muted video clip so it animates in
							the preview and export.
						</DialogDescription>
					</DialogHeader>
					<div className="flex h-72 items-center justify-center rounded-lg bg-muted p-2">
						{/* biome-ignore lint/performance/noImgElement: animated WebP preview */}
						<img
							src={large}
							alt={item.name}
							className="size-full object-contain"
						/>
					</div>
					<p className="text-sm text-muted-foreground">
						GIFs can include characters, film clips or brands owned by others.
						Check you have the right to use one before publishing.
					</p>
					<div className="flex gap-4 text-sm">
						<a
							href={`https://klipy.com/gifs/${slug}`}
							target="_blank"
							rel="noreferrer"
							className="text-primary underline"
						>
							GIF on KLIPY
						</a>
					</div>
					<Button disabled={adding} onClick={add}>
						{adding && <Spinner className="mr-2 size-4" />}Add to timeline
					</Button>
				</DialogContent>
			</Dialog>
		</div>
	);
}
