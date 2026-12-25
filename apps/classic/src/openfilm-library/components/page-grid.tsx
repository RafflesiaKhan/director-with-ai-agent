"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MediaTime } from "@/wasm";
import { searchLibrary, visualsOf } from "../catalogue";
import type { LibraryPageKind } from "../types";
import { LibraryPageCard } from "./page-card";

const PAGE = 24;

/** Every library page of one kind, with search. */
export function LibraryPageGrid({
	kind,
	title,
	about,
	where,
	startTimes,
}: {
	kind: LibraryPageKind;
	title: string;
	about: string;
	where?: string;
	startTimes?: (seconds: number) => MediaTime[];
}) {
	const [query, setQuery] = useState("");
	const [count, setCount] = useState(PAGE);
	const items = visualsOf(kind);
	const found = searchLibrary(items, query);
	return (
		<section aria-label={title} className="mt-5">
			<h3 className="text-sm font-semibold">{title}</h3>
			<p className="mt-1 text-xs text-muted-foreground">{about}</p>
			<Input
				aria-label={`Search ${title}`}
				placeholder={`Search ${items.length}`}
				className="my-2"
				value={query}
				onChange={({ currentTarget }) => {
					setQuery(currentTarget.value);
					setCount(PAGE);
				}}
			/>
			<div className="grid grid-cols-[repeat(auto-fill,minmax(7rem,1fr))] gap-2">
				{found.slice(0, count).map((page) => (
					<LibraryPageCard
						key={page.id}
						page={page}
						where={where}
						startTimes={startTimes}
					/>
				))}
			</div>
			{found.length === 0 && (
				<p className="text-sm text-muted-foreground">
					Nothing found. Try another word.
				</p>
			)}
			{found.length > count && (
				<Button
					variant="outline"
					size="sm"
					className="mt-2 w-full"
					onClick={() => setCount((value) => value + PAGE)}
				>
					Show more
				</Button>
			)}
		</section>
	);
}
