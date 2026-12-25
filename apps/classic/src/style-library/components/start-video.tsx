"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useEditor } from "@/editor/use-editor";
import { type CatalogueEntry, toVideoStyle } from "@/style-library/catalogue";

/** Creates a new project whose image prompts follow this style, then opens it. */
export function StartVideo({ entry }: { entry: CatalogueEntry }) {
	const editor = useEditor();
	const router = useRouter();
	const [busy, setBusy] = useState(false);

	const start = async () => {
		setBusy(true);
		try {
			const id = await editor.project.createNewProject({
				name: `${entry.name} video`,
				production: {
					drafts: [],
					activeVersion: 1,
					jobs: [],
					videoStyle: toVideoStyle(entry),
				},
			});
			router.push(`/editor/${id}`);
		} catch {
			setBusy(false);
		}
	};

	return (
		<Button variant="outline" onClick={start} disabled={busy}>
			{busy ? "Starting…" : "Start a video in this style"}
		</Button>
	);
}
