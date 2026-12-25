"use client";

import { LibraryPageCard } from "@/openfilm-library/components/page-card";
import type { LibraryPage } from "@/openfilm-library/types";
import { useStickersStore } from "../stickers-store";
import type { StickerItem } from "../types";

export function AnimatedStickerItem({
	item,
	page,
}: {
	item: StickerItem;
	page: LibraryPage;
}) {
	const addRecent = useStickersStore((store) => store.addToRecentStickers);
	return (
		<LibraryPageCard
			page={page}
			onAdded={() => addRecent({ stickerId: item.id })}
		/>
	);
}
