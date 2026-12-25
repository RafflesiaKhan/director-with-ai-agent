"use client";

import Image from "next/image";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { MediaTime } from "@/wasm";
import { libraryPosterUrl } from "../catalogue";
import type { LibraryPage } from "../types";
import { LibraryPageDialog } from "./page-dialog";

/** A library page's picture; opens the window where it is previewed, changed and added. */
export function LibraryPageCard({
	page,
	where,
	startTimes,
	onAdded,
}: {
	page: LibraryPage;
	/** Says where it will be added. */
	where?: string;
	/** Where to add it; the playhead when left out. */
	startTimes?: (seconds: number) => MediaTime[];
	onAdded?: () => void;
}) {
	const [open, setOpen] = useState(false);
	return (
		<div className="min-w-0">
			<Button
				variant="ghost"
				className="aspect-video h-auto w-full overflow-hidden rounded-lg border p-0"
				aria-label={`Preview ${page.name}`}
				onClick={() => setOpen(true)}
			>
				<Image
					src={libraryPosterUrl(page.id)}
					alt=""
					width={160}
					height={90}
					unoptimized
					loading="lazy"
					className="size-full object-cover"
				/>
			</Button>
			<p className="mt-1 truncate text-center text-xs" title={page.name}>
				{page.name}
			</p>
			{open && (
				<LibraryPageDialog
					page={page}
					where={where}
					startTimes={startTimes}
					onClose={() => setOpen(false)}
					onAdded={onAdded}
				/>
			)}
		</div>
	);
}
