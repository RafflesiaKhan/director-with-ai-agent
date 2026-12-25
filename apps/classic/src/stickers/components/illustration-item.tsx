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
import {
	createIllustrationFile,
	getIllustration,
	illustrationDetails,
} from "../providers/illustrations";
import { useStickersStore } from "../stickers-store";
import type { StickerItem } from "../types";

export function IllustrationItem({ item }: { item: StickerItem }) {
	const asset = getIllustration(item.id);
	const details = illustrationDetails(item.id);
	const addFiles = useAddExtensionMedia();
	const { addToRecentStickers } = useStickersStore();
	const [open, setOpen] = useState(false);
	const [adding, setAdding] = useState(false);
	const [failed, setFailed] = useState(false);
	async function add() {
		setAdding(true);
		try {
			await addFiles(async () => [await createIllustrationFile(item.id)], {
				provider: details.name,
				assetId: asset.id,
				url: details.url,
				creator: "Pablo Stanley",
				license: details.license,
				licenseUrl: details.licenseUrl,
			});
			addToRecentStickers({ stickerId: item.id });
			setOpen(false);
			toast.success(`${asset.name} added to the timeline`);
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not add the illustration.",
			);
		} finally {
			setAdding(false);
		}
	}
	return (
		<div className="min-w-0">
			<Button
				variant="ghost"
				className="aspect-square h-auto w-full rounded-xl bg-white p-2 hover:bg-white/90"
				aria-label={`Preview ${details.name} ${asset.name}`}
				onClick={() => setOpen(true)}
			>
				{failed ? (
					<span className="text-xs text-black">Preview unavailable</span>
				) : (
					<Image
						src={asset.file}
						alt={`${details.name} ${asset.name}`}
						width={160}
						height={160}
						unoptimized
						loading="lazy"
						className="size-full object-contain"
						onError={() => setFailed(true)}
					/>
				)}
			</Button>
			<p
				className="mt-1 truncate text-center text-xs text-muted-foreground"
				title={asset.name}
			>
				{asset.name}
			</p>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-w-lg">
					<DialogHeader>
						<DialogTitle>
							{details.name} · {asset.name}
						</DialogTitle>
						<DialogDescription>
							By Pablo Stanley · {details.license}. Local transparent PNG,
							rasterized from SVG.
						</DialogDescription>
					</DialogHeader>
					<div className="flex h-72 items-center justify-center rounded-lg bg-white p-4">
						<Image
							src={asset.file}
							alt={asset.name}
							width={400}
							height={400}
							unoptimized
							className="size-full object-contain"
						/>
					</div>
					{asset.collection === "humaaans" && (
						<p className="text-sm text-muted-foreground">
							Credit Pablo Stanley when sharing work containing this
							illustration (CC BY 4.0).
						</p>
					)}
					<div className="flex gap-4 text-sm">
						<a
							href={details.url}
							target="_blank"
							rel="noreferrer"
							className="text-primary underline"
						>
							Source collection
						</a>
						<a
							href={details.licenseUrl}
							target="_blank"
							rel="noreferrer"
							className="text-primary underline"
						>
							Licence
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
