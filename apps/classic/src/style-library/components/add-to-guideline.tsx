"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { listGuidelines } from "@/brand-guidelines/client";
import type { Guideline } from "@/brand-guidelines/schema";
import { Button } from "@/components/ui/button";
import { useHostedTrial } from "@/settings/feature-availability";
import {
	addLibraryStyle,
	type CatalogueEntry,
} from "@/style-library/catalogue";

const headers = { "X-OpenCut-Workspace": "1" };

/** Copies a library style into a chosen guideline; a ready guideline gets a new ready revision. */
export function AddToGuideline({ entry }: { entry: CatalogueEntry }) {
	const hosted = useHostedTrial();
	const [guidelines, setGuidelines] = useState<
		Awaited<ReturnType<typeof listGuidelines>>
	>([]);
	const [id, setId] = useState("");
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<
		{ ok: true; text: string; id: string } | { ok: false; text: string }
	>();

	useEffect(() => {
		if (hosted) return;
		listGuidelines()
			.then((items) => {
				setGuidelines(items);
				setId((current) => current || items[0]?.id || "");
			})
			.catch(() =>
				setResult({ ok: false, text: "Could not list guidelines." }),
			);
	}, [hosted]);

	if (hosted) return null;

	const add = async () => {
		setBusy(true);
		setResult(undefined);
		try {
			const read = await fetch(
				`/api/brand-guidelines?id=${encodeURIComponent(id)}`,
				{ headers },
			);
			if (!read.ok) throw new Error("Could not read that guideline.");
			const next = addLibraryStyle((await read.json()) as Guideline, entry);
			const saved = await fetch("/api/brand-guidelines", {
				method: "PUT",
				headers: {
					...headers,
					"Content-Type": "application/json",
					"If-Match": read.headers.get("ETag") ?? "missing",
				},
				body: JSON.stringify(next),
			});
			if (!saved.ok)
				throw new Error(
					saved.status === 409
						? "That guideline changed while adding; try again."
						: ((await saved.json()).error ?? "Saving the guideline failed."),
				);
			const guideline = (await saved.json()) as Guideline;
			setResult({
				ok: true,
				id: guideline.id,
				text:
					guideline.status === "ready"
						? `Added to ${guideline.identity.channelName} as style "${next.styles.at(-1)?.id}", ready revision ${guideline.revision}.`
						: `Added to the ${guideline.identity.channelName} draft as style "${next.styles.at(-1)?.id}".`,
			});
		} catch (cause) {
			setResult({
				ok: false,
				text: cause instanceof Error ? cause.message : "Adding failed.",
			});
		} finally {
			setBusy(false);
		}
	};

	return (
		<div className="flex flex-col gap-2">
			<div className="flex flex-wrap items-center gap-2">
				<select
					aria-label="Guideline"
					className="border-input bg-background h-9 rounded-md border px-3 text-sm shadow-xs"
					value={id}
					onChange={(event) => setId(event.target.value)}
					disabled={!guidelines.length}
				>
					{guidelines.map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
				</select>
				<Button onClick={add} disabled={!id || busy}>
					{busy ? "Adding…" : "Add to guideline"}
				</Button>
			</div>
			{result ? (
				<p
					role="status"
					className={result.ok ? "text-sm" : "text-destructive text-sm"}
				>
					{result.text}{" "}
					{result.ok ? (
						<Link
							href={`/brand-guidelines?id=${encodeURIComponent(result.id)}`}
							className="underline underline-offset-2"
						>
							Open the guideline
						</Link>
					) : null}
				</p>
			) : null}
		</div>
	);
}
