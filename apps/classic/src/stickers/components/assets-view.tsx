"use client";

import {
	MissingProvider,
	useBrowserProviderKey,
	useHostedTrial,
} from "@/settings/feature-availability";

import Image from "next/image";
import { MotionGraphicItem } from "./motion-graphic-item";
import { EmojiItem } from "./emoji-item";
import { AnimatedStickerItem } from "./animated-sticker-item";
import { getAnimatedSticker } from "../providers/motion-graphics";
import { IllustrationItem } from "./illustration-item";
import { MemeItem } from "./meme-item";
import { GifItem } from "./gif-item";
import { CatalogIconItem } from "./catalog-icon-item";
import type { CSSProperties } from "react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DraggableItem } from "@/components/editor/panels/assets/draggable-item";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
	ArrowLeft,
	Search,
	SlidersHorizontal,
	Shapes,
	Blocks,
	Film,
	Sparkles,
	Flag,
	Laugh,
	Smile,
	Square,
	Users,
} from "lucide-react";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import { useEditor } from "@/editor/use-editor";
import { buildElementFromSticker } from "@/stickers/build-element";
import { STICKER_CATEGORIES } from "@/stickers/categories";
import { getRegionLabel, resolveQueryToRegions } from "@/stickers";
import { parseShapeStickerId } from "@/stickers/providers/shapes";
import type { TimelineDragData } from "@/timeline/drag";
import type {
	StickerBrowseSection,
	StickerCategory,
	StickerItem as StickerData,
} from "@/stickers";
import { useStickersStore } from "@/stickers/stickers-store";
import { cn } from "@/utils/ui";
import { HappyIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";

export function StickersView() {
	const {
		searchQuery,
		searchStickers,
		selectedCategory,
		setSearchQuery,
		setSelectedCategory,
		iconColor,
		setIconColor,
	} = useStickersStore();

	const hosted = useHostedTrial();
	const klipyReady = useBrowserProviderKey("klipy");
	const gifsLocked = hosted && selectedCategory === "gifs" && !klipyReady;

	useEffect(() => {
		if (gifsLocked) return;
		const timer = window.setTimeout(() => {
			void searchStickers({ query: searchQuery });
		}, 300);
		return () => window.clearTimeout(timer);
	}, [gifsLocked, searchQuery, searchStickers]);

	const searchLabel =
		selectedCategory === "all"
			? "Search elements"
			: `Search ${STICKER_CATEGORIES[selectedCategory].toLowerCase()}`;

	return (
		<div className="flex h-full min-h-0 flex-col">
			<header className="flex h-11 shrink-0 items-center gap-2 px-3">
				{selectedCategory !== "all" && (
					<Button
						variant="ghost"
						size="icon"
						className="size-7"
						aria-label="Back to Elements"
						onClick={() => {
							setSearchQuery({ query: "" });
							setSelectedCategory({ category: "all" });
						}}
					>
						<ArrowLeft className="size-4" />
					</Button>
				)}
				<h2 className="flex-1 text-sm font-semibold">
					{selectedCategory === "all"
						? "Elements"
						: STICKER_CATEGORIES[selectedCategory]}
				</h2>
				{(selectedCategory === "icons" || selectedCategory === "logos") && (
					<Popover>
						<PopoverTrigger asChild>
							<Button
								variant="ghost"
								size="icon"
								className="size-7"
								aria-label="Appearance settings"
							>
								<SlidersHorizontal className="size-4" />
							</Button>
						</PopoverTrigger>
						<PopoverContent align="end" className="w-56 space-y-3">
							<p className="text-sm font-medium">Appearance</p>
							<label className="flex items-center justify-between gap-2 text-sm">
								Colour
								<input
									type="color"
									aria-label="Icon colour"
									value={iconColor}
									onChange={(event) => setIconColor(event.target.value)}
									className="h-8 w-10 cursor-pointer rounded border bg-background"
								/>
							</label>
							<p className="text-xs text-muted-foreground">
								Applies to the next item you add.
							</p>
						</PopoverContent>
					</Popover>
				)}
			</header>
			<form
				className="shrink-0 px-3 pb-3"
				onSubmit={(event) => {
					event.preventDefault();
					if (gifsLocked) return;
					void searchStickers({ query: searchQuery });
				}}
			>
				<div className="relative">
					<Input
						id="sticker-search"
						aria-label={searchLabel}
						placeholder={
							selectedCategory === "all" ? "Search elements" : searchLabel
						}
						value={searchQuery}
						onChange={(event) => setSearchQuery({ query: event.target.value })}
						showClearIcon
						onClear={() => setSearchQuery({ query: "" })}
						className="h-10 rounded-xl bg-background pl-10"
						containerClassName="w-full"
					/>
					<Button
						type="submit"
						variant="ghost"
						size="icon"
						className="absolute left-1 top-1 size-8 rounded-lg"
						aria-label="Search"
					>
						<Search className="size-4" />
					</Button>
				</div>
			</form>
			{(selectedCategory === "icons" || selectedCategory === "logos") && (
				<div className="flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-3 scrollbar-hidden">
					{(selectedCategory === "logos"
						? ["GitHub", "Spotify", "YouTube", "Docker"]
						: ["Arrows", "People", "Technology", "Education"]
					).map((query) => (
						<Button
							key={query}
							variant="outline"
							size="sm"
							className="h-7 shrink-0 rounded-full px-3 text-xs"
							onClick={() => setSearchQuery({ query })}
						>
							{query}
						</Button>
					))}
				</div>
			)}
			{selectedCategory === "illustrations" && (
				<div className="shrink-0 space-y-2 px-3 pb-3">
					<div className="flex flex-wrap gap-1.5">
						{[
							"Open Peeps",
							"Humaaans",
							"Busts",
							"Standing",
							"Sitting",
							"Scenes",
						].map((query) => (
							<Button
								key={query}
								variant="outline"
								size="sm"
								className="h-7 rounded-full px-3 text-xs"
								onClick={() => setSearchQuery({ query })}
							>
								{query}
							</Button>
						))}
					</div>
					<p className="text-xs text-muted-foreground">
						Local library · by Pablo Stanley. Humaaans requires attribution.
					</p>
				</div>
			)}
			{selectedCategory === "memes" && (
				<p className="shrink-0 px-3 pb-3 text-xs text-muted-foreground">
					Blank templates from{" "}
					<a
						href="https://imgflip.com"
						target="_blank"
						rel="noreferrer"
						className="underline"
					>
						Imgflip
					</a>
					. Add captions with Text. Templates are usually copyrighted images.
				</p>
			)}
			{selectedCategory === "gifs" && (
				<div className="shrink-0 space-y-2 px-3 pb-3">
					<div className="flex gap-1.5 overflow-x-auto scrollbar-hidden">
						{["Happy", "Wow", "Thank you", "Laughing", "Clapping", "Dance"].map(
							(query) => (
								<Button
									key={query}
									variant="outline"
									size="sm"
									className="h-7 shrink-0 rounded-full px-3 text-xs"
									onClick={() => setSearchQuery({ query })}
								>
									{query}
								</Button>
							),
						)}
					</div>
					<p className="text-xs text-muted-foreground">
						Powered by{" "}
						<a
							href="https://klipy.com"
							target="_blank"
							rel="noreferrer"
							className="underline"
						>
							KLIPY
						</a>
						. GIFs are added as short muted video clips.
					</p>
				</div>
			)}
			<div
				key={`${selectedCategory}:${searchQuery}`}
				className="min-h-0 flex-1 overflow-y-auto px-3 pb-4 pt-1"
			>
				<StickersContentView />
			</div>
		</div>
	);
}

function CategoryBrowser() {
	const { setSelectedCategory } = useStickersStore();
	const categories = [
		{
			id: "motion-graphics",
			icon: Sparkles,
			tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
		},
		{
			id: "emoji",
			icon: Smile,
			tone: "bg-yellow-500/10 text-yellow-600 dark:text-yellow-400",
		},
		{
			id: "icons",
			icon: Shapes,
			tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
		},
		{
			id: "logos",
			icon: Blocks,
			tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
		},
		{
			id: "shapes",
			icon: Square,
			tone: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
		},
		{
			id: "illustrations",
			icon: Users,
			tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
		},
		{
			id: "memes",
			icon: Laugh,
			tone: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
		},
		{
			id: "gifs",
			icon: Film,
			tone: "bg-fuchsia-500/10 text-fuchsia-600 dark:text-fuchsia-400",
		},
		{
			id: "flags",
			icon: Flag,
			tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
		},
	] as const;
	return (
		<section aria-label="Browse categories" className="space-y-3">
			<h3 className="text-sm font-semibold">Browse categories</h3>
			<div className="grid grid-cols-2 gap-2">
				{categories.map(({ id, icon: Icon, tone }) => (
					<Button
						key={id}
						variant="ghost"
						className="h-auto flex-col gap-2 rounded-xl px-2 py-3"
						onClick={() => setSelectedCategory({ category: id })}
					>
						<span
							className={cn(
								"flex size-12 items-center justify-center rounded-2xl",
								tone,
							)}
						>
							<Icon className="size-6" />
						</span>
						<span className="text-xs font-medium">
							{STICKER_CATEGORIES[id]}
						</span>
					</Button>
				))}
			</div>
		</section>
	);
}

function StickerGrid({
	items,
	shouldCapSize = false,
}: {
	items: StickerData[];
	shouldCapSize?: boolean;
}) {
	const gridStyle: CSSProperties & {
		"--sticker-min": string;
		"--sticker-max"?: string;
	} = {
		gridTemplateColumns: items.some(
			(item) =>
				item.provider === "illustrations" ||
				item.provider === "memes" ||
				item.provider === "gifs",
		)
			? "repeat(2, minmax(0, 1fr))"
			: shouldCapSize
				? "repeat(auto-fill, minmax(var(--sticker-min, 80px), var(--sticker-max, 140px)))"
				: "repeat(auto-fill, minmax(var(--sticker-min, 80px), 1fr))",
		"--sticker-min": "60px",
		...(shouldCapSize ? { "--sticker-max": "140px" } : {}),
	};

	return (
		<div className="grid gap-2" style={gridStyle}>
			{items.map((item) => (
				<StickerItem key={item.id} item={item} shouldCapSize={shouldCapSize} />
			))}
		</div>
	);
}

function StickerRow({ items }: { items: StickerData[] }) {
	return (
		<div className="flex gap-2 overflow-x-auto pb-1 scrollbar-hidden">
			{items.map((item) => (
				<div key={item.id} className="w-16 shrink-0">
					<StickerItem item={item} shouldCapSize containerClassName="w-full" />
				</div>
			))}
		</div>
	);
}

function EmptyView({ message }: { message: string }) {
	return (
		<div className="bg-background flex h-full flex-col items-center justify-center gap-3 p-4">
			<HugeiconsIcon
				icon={HappyIcon}
				className="text-muted-foreground size-10"
			/>
			<div className="flex flex-col gap-2 text-center">
				<p className="text-lg font-medium">No elements found</p>
				<p className="text-muted-foreground text-sm text-balance">{message}</p>
			</div>
		</div>
	);
}

function RegionBanner({ region }: { region: string }) {
	return (
		<div className="flex h-7 items-center gap-1.5 rounded-lg border border-sky-100 bg-sky-50 px-2">
			<svg
				width="12"
				height="12"
				viewBox="0 0 24 24"
				fill="none"
				stroke="currentColor"
				strokeWidth="2"
				strokeLinecap="round"
				strokeLinejoin="round"
				className="shrink-0 text-sky-600"
				aria-hidden="true"
			>
				<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
				<circle cx="12" cy="10" r="3" />
			</svg>
			<span className="text-xs font-semibold text-sky-600">{region}</span>
		</div>
	);
}

function StickersContentView() {
	const {
		browseContent,
		clearRecentStickers,
		isBrowsing,
		isSearching,
		searchQuery,
		searchResults,
		selectedCategory,
		setSelectedCategory,
		viewMode,
		error,
		searchStickers,
	} = useStickersStore();

	const hosted = useHostedTrial();
	const klipyReady = useBrowserProviderKey("klipy");
	if (hosted && selectedCategory === "gifs" && !klipyReady)
		return <MissingProvider provider="klipy" />;

	if (error)
		return (
			<div role="alert" className="flex flex-col gap-3 py-4 text-sm">
				<p>{error}</p>
				<Button
					variant="outline"
					onClick={() => {
						void searchStickers({ query: searchQuery });
					}}
				>
					Try again
				</Button>
			</div>
		);

	if (viewMode === "search") {
		if (isSearching) {
			return (
				<div className="flex items-center justify-center py-8">
					<Spinner className="text-muted-foreground size-6" />
				</div>
			);
		}

		if (searchResults?.items.length) {
			const normalizedQuery = searchQuery.trim().toLowerCase();
			const isRegionSearch =
				selectedCategory === "flags" &&
				resolveQueryToRegions({ query: normalizedQuery }) !== null;
			const regionLabel = getRegionLabel({ query: normalizedQuery });

			return (
				<div className="flex flex-col gap-3 pb-4">
					{isRegionSearch && <RegionBanner region={regionLabel} />}
					<div className="flex items-center justify-between">
						<span className="text-muted-foreground text-sm">
							{searchResults.items.length} of {searchResults.total} results
						</span>
					</div>
					<StickerGrid items={searchResults.items} />
					{searchResults.hasMore && (
						<p className="text-muted-foreground text-xs">
							Refine your search for more specific results.
						</p>
					)}
				</div>
			);
		}

		// "all" tab search — sections are in browseContent, fall through to section rendering below
		if (selectedCategory !== "all" && searchQuery) {
			return <EmptyView message={`No elements found for "${searchQuery}"`} />;
		}
	}

	if (isBrowsing && !browseContent) {
		return (
			<div className="flex items-center justify-center py-8">
				<Spinner className="text-muted-foreground size-6" />
			</div>
		);
	}

	if (!browseContent?.sections.length) {
		const categoryLabel = STICKER_CATEGORIES[selectedCategory];
		return (
			<EmptyView
				message={
					viewMode === "search"
						? `No elements found for "${searchQuery}"`
						: selectedCategory === "all"
							? "No elements available yet."
							: `No elements available in ${categoryLabel.toLowerCase()} yet.`
				}
			/>
		);
	}

	const recent = browseContent.sections.find(
		(section) => section.id === "recent",
	);
	return (
		<div className="flex flex-col gap-6 pb-4">
			{recent && (
				<StickerSection
					section={recent}
					onClearRecent={clearRecentStickers}
					onSeeAll={(category) => setSelectedCategory({ category })}
				/>
			)}
			{selectedCategory === "all" && !searchQuery && <CategoryBrowser />}
			{browseContent.sections
				.filter((section) => section.id !== "recent")
				.map((section) => (
					<StickerSection
						key={section.id}
						section={section}
						onClearRecent={clearRecentStickers}
						onSeeAll={(category) => setSelectedCategory({ category })}
					/>
				))}
		</div>
	);
}

function StickerSection({
	section,
	onClearRecent,
	onSeeAll,
}: {
	section: StickerBrowseSection;
	onClearRecent: () => void;
	onSeeAll: (category: StickerCategory) => void;
}) {
	const isIllustration =
		section.id.startsWith("illustrations") ||
		section.id.startsWith("memes") ||
		section.id.startsWith("gifs");
	const [visibleCount, setVisibleCount] = useState(isIllustration ? 24 : 60);
	const isLong = section.id === "logos" || section.id === "emoji";
	const items =
		isLong || isIllustration
			? section.items.slice(0, visibleCount)
			: section.items;
	const hasHeader =
		Boolean(section.title) || section.id === "recent" || section.action;

	return (
		<div className="flex flex-col gap-2">
			{hasHeader && (
				<div className="flex items-center justify-between gap-2">
					{section.title ? (
						<h3 className="text-sm font-semibold">{section.title}</h3>
					) : (
						<div />
					)}

					<div className="ml-auto flex items-center gap-2">
						{section.id === "recent" && (
							<Button
								onClick={onClearRecent}
								variant="text"
								size="sm"
								className="h-auto gap-1 p-0 text-xs text-muted-foreground"
							>
								Clear
							</Button>
						)}

						{section.action?.type === "see-all" && section.action.category && (
							<Button
								variant="text"
								size="sm"
								className="h-auto gap-1 p-0 text-xs text-primary"
								onClick={() => {
									onSeeAll(section.action?.category as StickerCategory);
								}}
							>
								See all
							</Button>
						)}
					</div>
				</div>
			)}

			{section.layout === "row" ? (
				<StickerRow items={section.items} />
			) : (
				<StickerGrid items={items} />
			)}
			{(isLong || isIllustration) &&
				section.layout !== "row" &&
				section.items.length > visibleCount && (
					<Button
						variant="outline"
						onClick={() =>
							setVisibleCount((count) => count + (isIllustration ? 24 : 60))
						}
					>
						Load more{" "}
						{section.id.startsWith("memes")
							? "memes"
							: section.id.startsWith("gifs")
								? "GIFs"
								: isIllustration
									? "illustrations"
									: section.id}
					</Button>
				)}
		</div>
	);
}

interface StickerItemProps {
	item: StickerData;
	shouldCapSize?: boolean;
	containerClassName?: string;
}

function StickerItem({
	item,
	shouldCapSize = false,
	containerClassName,
}: StickerItemProps) {
	const editor = useEditor();
	const { addToRecentStickers } = useStickersStore();
	const [isAdding, setIsAdding] = useState(false);
	const [hasImageError, setHasImageError] = useState(false);

	useEffect(() => {
		if (!item.id) {
			return;
		}

		setHasImageError(false);
	}, [item.id]);

	const displayName = item.name;
	const shapePreset =
		item.provider === "shapes"
			? parseShapeStickerId({ stickerId: item.id })
			: null;

	if (item.provider === "motion-graphics") {
		const sticker = getAnimatedSticker(item.id);
		return sticker ? (
			<AnimatedStickerItem item={item} page={sticker} />
		) : (
			<MotionGraphicItem item={item} />
		);
	}

	if (item.provider === "emoji") return <EmojiItem item={item} />;

	if (item.provider === "illustrations")
		return <IllustrationItem item={item} />;

	if (item.provider === "memes") return <MemeItem item={item} />;

	if (item.provider === "gifs") return <GifItem item={item} />;

	if (item.provider === "icons" || item.provider === "logos") {
		return <CatalogIconItem item={item} />;
	}

	const handleAdd = async () => {
		setIsAdding(true);
		try {
			const currentTime = editor.playback.getCurrentTime();

			const element = await buildElementFromSticker(item, currentTime);

			editor.timeline.insertElement({
				placement: { mode: "auto" },
				element,
			});

			addToRecentStickers({ stickerId: item.id });
		} catch (error) {
			console.error("Failed to add sticker:", error);
			toast.error("Failed to add sticker to timeline");
		} finally {
			setIsAdding(false);
		}
	};

	const preview = (
		<div className="flex size-full items-center justify-center p-3">
			{hasImageError ? (
				<span className="text-muted-foreground text-center text-xs break-all">
					{displayName}
				</span>
			) : (
				<Image
					src={item.previewUrl}
					alt={displayName}
					width={64}
					height={64}
					className="size-full object-contain"
					style={
						shouldCapSize
							? {
									maxWidth: "var(--sticker-max, 160px)",
									maxHeight: "var(--sticker-max, 160px)",
								}
							: undefined
					}
					onError={() => setHasImageError(true)}
					loading="lazy"
					unoptimized
				/>
			)}
		</div>
	);

	const dragData: TimelineDragData = shapePreset
		? {
				id: item.id,
				type: "graphic",
				name: displayName,
				definitionId: shapePreset.definitionId,
				params: shapePreset.params ?? {},
			}
		: {
				id: item.id,
				type: "sticker",
				name: displayName,
				stickerId: item.id,
			};

	return (
		<div
			className={cn("relative", isAdding && "pointer-events-none opacity-50")}
		>
			<DraggableItem
				name={displayName}
				preview={preview}
				dragData={dragData}
				onAddToTimeline={handleAdd}
				aspectRatio={1}
				shouldShowLabel={Boolean(shapePreset)}
				isRounded
				variant="card"
				containerClassName={containerClassName ?? "w-full"}
			/>
			{isAdding && (
				<div className="absolute inset-0 z-10 flex items-center justify-center rounded-md bg-black/60">
					<Spinner className="size-6 text-white" />
				</div>
			)}
		</div>
	);
}
