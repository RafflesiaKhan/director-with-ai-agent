"use client";

import Image from "next/image";
import { useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAddExtensionMedia } from "@/media/use-add-extension-media";
import { createIconFile } from "../icon-file";
import { getIconDetails, iconSvgUrl } from "../providers/iconify";
import { useStickersStore } from "../stickers-store";
import type { StickerItem } from "../types";

export function CatalogIconItem({ item }: { item: StickerItem }) {
	const addFiles = useAddExtensionMedia();
	const { iconColor, addToRecentStickers } = useStickersStore();
	const [adding, setAdding] = useState(false);
	const [failed, setFailed] = useState(false);
	const details = getIconDetails(item.id);
	const add = async () => {
		setAdding(true);
		try {
			await addFiles(async () => [await createIconFile(item.id, iconColor)], {
				provider: details.collection,
				assetId: `${details.prefix}:${details.slug}`,
				url: details.url,
				license: details.license,
				licenseUrl: details.licenseUrl,
			});
			addToRecentStickers({ stickerId: item.id });
			toast.success(`${item.name} added to the timeline`);
		} catch (error) {
			toast.error(
				error instanceof Error ? error.message : "Could not add the icon.",
			);
		} finally {
			setAdding(false);
		}
	};
	return (
		<div className="group relative min-w-0">
			<Button
				variant="ghost"
				className="relative aspect-square h-auto w-full rounded-xl bg-muted/30 p-3 hover:bg-accent"
				disabled={adding}
				onClick={add}
				aria-label={`Add ${item.name} to timeline`}
				title={item.name}
			>
				{adding ? (
					<Spinner className="size-5" />
				) : failed ? (
					<span className="text-xs font-normal">Preview unavailable</span>
				) : (
					<Image
						src={iconSvgUrl(item.id, iconColor)}
						alt={item.name}
						width={64}
						height={64}
						unoptimized
						className="size-full object-contain"
						onError={() => setFailed(true)}
					/>
				)}
				{!adding && (
					<Plus
						aria-hidden="true"
						className="absolute bottom-1 right-1 size-4 rounded-full bg-background opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
					/>
				)}
			</Button>
			<p
				className="mt-1 truncate text-center text-xs text-muted-foreground"
				title={item.name}
			>
				{item.name}
			</p>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button
						variant="ghost"
						size="icon"
						aria-label={`Details for ${item.name}`}
						className="absolute right-1 top-1 size-6 rounded-full bg-background/90 opacity-0 group-hover:opacity-100 focus:opacity-100 data-[state=open]:opacity-100"
					>
						<MoreHorizontal className="size-3.5" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="end">
					<DropdownMenuLabel>{details.collection}</DropdownMenuLabel>
					<DropdownMenuItem asChild>
						<a href={details.url} target="_blank" rel="noreferrer">
							View source
						</a>
					</DropdownMenuItem>
					<DropdownMenuItem asChild>
						<a href={details.licenseUrl} target="_blank" rel="noreferrer">
							Licence: {details.license}
						</a>
					</DropdownMenuItem>
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}
