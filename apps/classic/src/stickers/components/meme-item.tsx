"use client";
import Image from "next/image";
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
import { createMemeFile } from "../providers/memes";
import { useStickersStore } from "../stickers-store";
import type { StickerItem } from "../types";

export function MemeItem({ item }: { item: StickerItem }) {
	const addFiles = useAddExtensionMedia();
	const { addToRecentStickers } = useStickersStore();
	const [open, setOpen] = useState(false);
	const [adding, setAdding] = useState(false);
	const [failed, setFailed] = useState(false);
	const templateId = item.id.replace(/^memes:/, "");
	async function add() {
		setAdding(true);
		try {
			await addFiles(async () => [await createMemeFile(item.id)], {
				provider: "Imgflip",
				assetId: templateId,
				url: `https://imgflip.com/memetemplate/${templateId}`,
				license: "Third-party image — not licensed by Imgflip",
				licenseUrl: "https://imgflip.com/terms",
			});
			addToRecentStickers({ stickerId: item.id });
			setOpen(false);
			toast.success(`${item.name} added to the timeline`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not add the meme.",
			);
		} finally {
			setAdding(false);
		}
	}
	return (
		<div className="min-w-0">
			<Button
				variant="ghost"
				className="aspect-square h-auto w-full overflow-hidden rounded-xl bg-muted p-0 hover:opacity-90"
				aria-label={`Preview meme ${item.name}`}
				onClick={() => setOpen(true)}
			>
				{failed ? (
					<span className="text-xs">Preview unavailable</span>
				) : (
					<Image
						src={item.previewUrl}
						alt={item.name}
						width={160}
						height={160}
						unoptimized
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
							Blank meme template from Imgflip. Add your captions with the Text
							tool after placing it.
						</DialogDescription>
					</DialogHeader>
					<div className="flex h-72 items-center justify-center rounded-lg bg-muted p-2">
						<Image
							src={item.previewUrl}
							alt={item.name}
							width={400}
							height={400}
							unoptimized
							className="size-full object-contain"
						/>
					</div>
					<p className="text-sm text-muted-foreground">
						Meme templates are usually copyrighted images (film stills, photos,
						artwork). Imgflip does not license them. Check you have the right to
						use one, for example for commentary or parody, before publishing.
					</p>
					<div className="flex gap-4 text-sm">
						<a
							href={`https://imgflip.com/memetemplate/${templateId}`}
							target="_blank"
							rel="noreferrer"
							className="text-primary underline"
						>
							Template on Imgflip
						</a>
						<a
							href="https://imgflip.com/terms"
							target="_blank"
							rel="noreferrer"
							className="text-primary underline"
						>
							Imgflip terms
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
