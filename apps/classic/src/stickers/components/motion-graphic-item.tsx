"use client";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import { getMotionGraphic } from "@/motion-graphics/catalogue";
import { useAddExtensionMedia } from "@/media/use-add-extension-media";
import { MAX_GIF_BYTES } from "@/media/animated-gif";
import { useStickersStore } from "../stickers-store";
import type { StickerItem } from "../types";
const checkerboard = {
	backgroundImage:
		"conic-gradient(var(--muted) 25%, transparent 0 50%, var(--muted) 0 75%, transparent 0)",
	backgroundSize: "24px 24px",
};
export function MotionGraphicItem({ item }: { item: StickerItem }) {
	const asset = getMotionGraphic(item.id);
	const [open, setOpen] = useState(false);
	const [playing, setPlaying] = useState(false);
	const [adding, setAdding] = useState(false);
	const addFiles = useAddExtensionMedia();
	const addRecent = useStickersStore((store) => store.addToRecentStickers);
	async function add() {
		if (!asset) return;
		setAdding(true);
		try {
			await addFiles(
				async () => {
					const response = await fetch(asset.file, {
						signal: AbortSignal.timeout(15000),
					});
					if (!response.ok)
						throw new Error("Could not load this local motion graphic.");
					const blob = await response.blob();
					if (blob.type !== "image/gif" || blob.size > MAX_GIF_BYTES)
						throw new Error("Invalid motion graphic file.");
					return [new File([blob], `${asset.name}.gif`, { type: "image/gif" })];
				},
				{
					provider: "User-supplied Motion Graphics",
					assetId: asset.id,
					url: asset.file,
					license: "User-supplied; rights not independently verified",
					licenseUrl: "https://openai.com/policies/terms-of-use/",
					attribution:
						"Supplied by the project owner as a ChatGPT-created animation. Confirm rights before publishing.",
				},
			);
			addRecent({ stickerId: item.id });
			setOpen(false);
			setPlaying(false);
			toast.success("GIF overlay added to timeline.");
		} catch (error) {
			toast.error(
				error instanceof Error
					? error.message
					: "Could not add the motion graphic.",
			);
		} finally {
			setAdding(false);
		}
	}
	if (!asset) return null;
	return (
		<div className="min-w-0">
			<Button
				variant="ghost"
				className="aspect-square h-auto w-full rounded-xl border p-2"
				style={checkerboard}
				aria-label={`Preview ${asset.name}`}
				onClick={() => {
					setPlaying(false);
					setOpen(true);
				}}
			>
				<Image
					src={asset.poster}
					alt={asset.name}
					width={160}
					height={160}
					unoptimized
					className="size-full object-contain"
				/>
			</Button>
			<p className="mt-1 text-center text-xs">
				{asset.name} · {asset.duration} s
			</p>
			<Dialog
				open={open}
				onOpenChange={(value) => {
					setOpen(value);
					if (!value) setPlaying(false);
				}}
			>
				<DialogContent className="max-w-lg">
					<DialogHeader>
						<DialogTitle>{asset.name}</DialogTitle>
						<DialogDescription>
							Transparent 9:16 overlay · 8-second loop. Supplied by you; rights
							are not independently verified.
						</DialogDescription>
					</DialogHeader>
					<div
						className="flex h-72 items-center justify-center rounded-lg border"
						style={checkerboard}
					>
						<Image
							key={String(playing)}
							src={playing ? asset.file : asset.poster}
							alt={`${asset.name} ${playing ? "animation" : "poster"}`}
							width={270}
							height={480}
							unoptimized
							className="h-full w-auto object-contain"
						/>
					</div>
					<Button
						variant="outline"
						onClick={() => setPlaying((value) => !value)}
					>
						{playing ? "Pause preview" : "Play preview"}
					</Button>
					<p className="text-xs text-muted-foreground">
						Import keeps the GIF frames and transparency. The animation loops
						when you extend its clip. Add your own GIFs through Media → Import.
						Animation requires ImageDecoder support (Chrome or Edge). Other
						browsers import a still image.
					</p>
					<Button disabled={adding} onClick={() => void add()}>
						{adding ? "Adding…" : "Add overlay to timeline"}
					</Button>
				</DialogContent>
			</Dialog>
		</div>
	);
}
