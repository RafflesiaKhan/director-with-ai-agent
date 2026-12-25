"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
	type CatalogueEntry,
	formatLabels,
	styleFormats,
	styleSources,
} from "@/style-library/catalogue";

/** The fields the grid needs; the full texts stay on the server. */
export type StyleCard = Pick<
	CatalogueEntry,
	| "source"
	| "slug"
	| "name"
	| "nameZh"
	| "category"
	| "line"
	| "uses"
	| "formats"
	| "worksAs"
>;

const selectClass =
	"border-input bg-background h-9 rounded-md border px-3 text-sm shadow-xs";

export function StyleBrowser({ styles }: { styles: StyleCard[] }) {
	const [query, setQuery] = useState("");
	const [category, setCategory] = useState("");
	const [format, setFormat] = useState("");
	const [worksAs, setWorksAs] = useState("");

	const categories = useMemo(
		() => [...new Set(styles.map((style) => style.category))].sort(),
		[styles],
	);
	const shown = useMemo(() => {
		const words = query.toLowerCase().split(/\s+/).filter(Boolean);
		return styles.filter((style) => {
			const text = [
				style.name,
				style.nameZh,
				style.line,
				style.category,
				...style.uses,
				...style.formats.map((id) => formatLabels[id]),
			]
				.join(" ")
				.toLowerCase();
			return (
				words.every((word) => text.includes(word)) &&
				(!category || style.category === category) &&
				(!format || style.formats.includes(format as never)) &&
				(!worksAs || style.worksAs === worksAs)
			);
		});
	}, [styles, query, category, format, worksAs]);

	return (
		<div className="flex flex-col gap-6">
			<div className="flex flex-wrap items-center gap-3">
				<Input
					aria-label="Search styles"
					placeholder="Search styles…"
					value={query}
					onChange={(event) => setQuery(event.target.value)}
					className="w-64"
				/>
				<select
					aria-label="Category"
					className={selectClass}
					value={category}
					onChange={(event) => setCategory(event.target.value)}
				>
					<option value="">All categories</option>
					{categories.map((name) => (
						<option key={name}>{name}</option>
					))}
				</select>
				<select
					aria-label="YouTube format"
					className={selectClass}
					value={format}
					onChange={(event) => setFormat(event.target.value)}
				>
					<option value="">All formats</option>
					{styleFormats.map((id) => (
						<option key={id} value={id}>
							{formatLabels[id]}
						</option>
					))}
				</select>
				<select
					aria-label="Works today as"
					className={selectClass}
					value={worksAs}
					onChange={(event) => setWorksAs(event.target.value)}
				>
					<option value="">Any production</option>
					<option value="images">Works as images today</option>
					<option value="code-drawn">Needs code-drawn animation</option>
				</select>
				<span className="text-muted-foreground text-sm" role="status">
					{shown.length} of {styles.length} styles
				</span>
			</div>

			<ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
				{shown.map((style) => (
					<li key={`${style.source}/${style.slug}`}>
						<Link
							href={`/style-library/${style.source}/${style.slug}`}
							className="bg-card hover:border-foreground/40 flex h-full flex-col overflow-hidden rounded-lg border transition-colors"
						>
							{styleSources[style.source].posters ? (
								// biome-ignore lint/performance/noImgElement: small static posters
								<img
									src={`/style-library/${style.source}/${style.slug}.webp`}
									alt=""
									loading="lazy"
									className="aspect-video w-full object-cover"
								/>
							) : (
								<div className="bg-muted text-muted-foreground flex aspect-video w-full items-center justify-center p-4 text-center text-sm">
									{styleSources[style.source].name} · text only
								</div>
							)}
							<div className="flex flex-1 flex-col gap-2 p-4">
								<div className="flex items-baseline justify-between gap-2">
									<h2 className="font-semibold">{style.name}</h2>
									<span className="text-muted-foreground shrink-0 text-xs">
										{style.category}
									</span>
								</div>
								<p className="text-muted-foreground line-clamp-3 text-sm">
									{style.line}
								</p>
								<div className="mt-auto flex flex-wrap gap-1.5 pt-2">
									<Badge
										variant={
											style.worksAs === "images" ? "default" : "secondary"
										}
									>
										{style.worksAs === "images" ? "Images" : "Code-drawn"}
									</Badge>
									<Badge variant="outline">
										{styleSources[style.source].licence}
									</Badge>
								</div>
							</div>
						</Link>
					</li>
				))}
			</ul>
		</div>
	);
}
