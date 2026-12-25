import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { providerFetch } from "@/settings/browser-keys";
import {
	MissingProvider,
	useBrowserProviderKey,
	useHostedTrial,
} from "@/settings/feature-availability";
import { useSoundsStore } from "@/sounds/sounds-store";
import type { SoundEffect } from "@/sounds/types";
import type { SoundPlayer } from "@/sounds/use-sound-player";
import { WebSoundRow } from "./sound-row";

/** Freesound results for the words in the SFX search box. Give it `key={words}`. */
export function WebSounds({
	words,
	player,
}: {
	words: string;
	player: SoundPlayer;
}) {
	const hosted = useHostedTrial();
	const ready = useBrowserProviderKey("freesound");
	const { loadSavedSounds, isSoundSaved, toggleSavedSound } = useSoundsStore();
	const [sounds, setSounds] = useState<SoundEffect[] | null>(null);
	const [page, setPage] = useState(0);
	const [hasMore, setHasMore] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const active = useRef(true);

	useEffect(() => {
		active.current = true;
		void loadSavedSounds();
		return () => {
			active.current = false;
		};
	}, [loadSavedSounds]);

	const search = async () => {
		setBusy(true);
		setError("");
		try {
			const params = new URLSearchParams({
				q: words,
				type: "effects",
				page: String(page + 1),
			});
			const response = await providerFetch(
				`/api/sounds/search?${params}`,
				"freesound",
			);
			const data = await response.json();
			if (!active.current) return;
			if (!response.ok) throw new Error(data.error);
			setSounds([...(sounds ?? []), ...data.results]);
			setPage(page + 1);
			setHasMore(Boolean(data.next));
		} catch (cause) {
			if (active.current)
				setError(
					(cause instanceof Error && cause.message) ||
						"Could not search the web.",
				);
		} finally {
			if (active.current) setBusy(false);
		}
	};

	return (
		<section className="mt-4 flex flex-col gap-3" aria-label="Web sounds">
			<h3 className="text-sm font-semibold">More from the web</h3>
			{hosted && !ready ? (
				<MissingProvider provider="freesound" />
			) : (
				<>
					{sounds && (
						<ul className="flex flex-col gap-2" aria-label="Web results">
							{sounds.map((sound) => (
								<WebSoundRow
									key={sound.id}
									sound={sound}
									player={player}
									saved={isSoundSaved({ soundId: sound.id })}
									onSave={() => void toggleSavedSound({ soundEffect: sound })}
								/>
							))}
						</ul>
					)}
					{sounds?.length === 0 && (
						<p role="status" className="text-muted-foreground text-sm">
							No sounds found on the web.
						</p>
					)}
					{error && (
						<p role="alert" className="text-destructive text-sm">
							{error}
						</p>
					)}
					{(!sounds || hasMore) && (
						<Button
							variant="outline"
							size="sm"
							className="w-full"
							disabled={busy}
							onClick={() => void search()}
						>
							{busy
								? "Searching…"
								: sounds
									? "Load more"
									: `Search the web for “${words}”`}
						</Button>
					)}
				</>
			)}
		</section>
	);
}
