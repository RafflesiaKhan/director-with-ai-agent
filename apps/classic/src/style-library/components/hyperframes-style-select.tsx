"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Label } from "@/components/ui/label";
import {
	type CatalogueEntry,
	catalogueSchema,
	type StyleSource,
	styleSources,
	visibleEntries,
} from "@/style-library/catalogue";

export type StyleRef = { source: string; slug: string };

/** The HyperFrames tab's "Style" select: a library style the run follows, or none. */
export function HyperframesStyleSelect({
	value,
	onChange,
	disabled,
	className,
}: {
	value: StyleRef | null;
	onChange: (next: StyleRef | null) => void;
	disabled: boolean;
	className: string;
}) {
	const [entries, setEntries] = useState<CatalogueEntry[]>([]);

	useEffect(() => {
		// Loaded on demand so the catalogue stays out of the editor bundle.
		import("@/style-library/catalogue.json").then(({ default: data }) =>
			setEntries(
				visibleEntries(catalogueSchema.parse(data)).sort((a, b) =>
					a.name.localeCompare(b.name),
				),
			),
		);
	}, []);

	if (!entries.length) return null;
	const sources = Object.keys(styleSources).filter((source) =>
		entries.some((entry) => entry.source === source),
	) as StyleSource[];
	const key = value ? `${value.source}/${value.slug}` : "";
	return (
		<>
			<Label htmlFor="hyperframes-style">Style</Label>
			<select
				id="hyperframes-style"
				className={className}
				disabled={disabled}
				value={key}
				onChange={(event) => {
					const [source, slug] = event.target.value.split("/");
					onChange(slug ? { source, slug } : null);
				}}
			>
				<option value="">No library style</option>
				{sources.map((source) => (
					<optgroup key={source} label={styleSources[source].name}>
						{entries
							.filter((entry) => entry.source === source)
							.map((entry) => (
								<option
									key={`${entry.source}/${entry.slug}`}
									value={`${entry.source}/${entry.slug}`}
								>
									{entry.name} · {styleSources[source].name}
								</option>
							))}
					</optgroup>
				))}
			</select>
			{value ? (
				<p className="text-muted-foreground text-xs">
					The run reads this style's full text.{" "}
					<Link
						href={`/style-library/${value.source}/${value.slug}`}
						target="_blank"
						className="underline underline-offset-2"
					>
						See the style
					</Link>
				</p>
			) : null}
		</>
	);
}
