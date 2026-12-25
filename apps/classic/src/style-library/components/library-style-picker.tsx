"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { Guideline } from "@/brand-guidelines/schema";
import { Button } from "@/components/ui/button";
import {
	addLibraryStyle,
	type CatalogueEntry,
	catalogueSchema,
	styleSources,
	visibleEntries,
} from "@/style-library/catalogue";

/** "Add from library" on the guideline form: copies a style into the unsaved form. */
export function LibraryStylePicker({
	guideline,
	onChange,
}: {
	guideline: Guideline;
	onChange: (next: Guideline) => void;
}) {
	const [entries, setEntries] = useState<CatalogueEntry[]>([]);
	const [key, setKey] = useState("");
	const [error, setError] = useState<string>();

	useEffect(() => {
		// Loaded on demand so the catalogue stays out of the page bundle.
		import("@/style-library/catalogue.json").then(({ default: data }) =>
			setEntries(
				visibleEntries(catalogueSchema.parse(data)).sort((a, b) =>
					a.name.localeCompare(b.name),
				),
			),
		);
	}, []);

	const fromLibrary = guideline.styles.filter((style) => style.libraryRef);
	if (!entries.length && !fromLibrary.length) return null;

	const add = () => {
		const entry = entries.find(
			({ source, slug }) => `${source}/${slug}` === key,
		);
		if (!entry) return;
		try {
			onChange(addLibraryStyle(guideline, entry));
			setError(undefined);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "Could not add it.");
		}
	};

	return (
		<div className="flex flex-col gap-2 rounded-md border p-4">
			<h3 className="font-medium">Add from the style library</h3>
			<p className="text-muted-foreground text-sm">
				Copies the style in for you to edit; save to keep it.{" "}
				<Link href="/style-library" className="underline underline-offset-2">
					Browse the library
				</Link>
			</p>
			{entries.length ? (
				<div className="flex flex-wrap items-center gap-2">
					<select
						aria-label="Library style"
						className="border-input bg-background h-9 rounded-md border px-3 text-sm shadow-xs"
						value={key}
						onChange={(event) => setKey(event.target.value)}
					>
						<option value="">Choose a style…</option>
						{entries.map((entry) => (
							<option
								key={`${entry.source}/${entry.slug}`}
								value={`${entry.source}/${entry.slug}`}
							>
								{entry.name} ({entry.category})
							</option>
						))}
					</select>
					<Button variant="outline" onClick={add} disabled={!key}>
						Add style
					</Button>
				</div>
			) : null}
			{error ? (
				<p role="status" className="text-destructive text-sm">
					{error}
				</p>
			) : null}
			{fromLibrary.map(({ id, name, libraryRef }) =>
				libraryRef ? (
					<p key={id} className="text-muted-foreground text-sm">
						{name || id}: from{" "}
						{styleSources[libraryRef.source as keyof typeof styleSources]
							?.name ?? libraryRef.source}{" "}
						·{" "}
						<Link
							href={`/style-library/${libraryRef.source}/${libraryRef.slug}`}
							className="underline underline-offset-2"
						>
							{entries.find(
								({ source, slug }) =>
									source === libraryRef.source && slug === libraryRef.slug,
							)?.name ?? libraryRef.slug}
						</Link>{" "}
						· {libraryRef.licence}
					</p>
				) : null,
			)}
		</div>
	);
}
