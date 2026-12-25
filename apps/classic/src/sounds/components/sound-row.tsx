import {
	FavouriteIcon,
	PauseIcon,
	PlayIcon,
	PlusSignIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
	fetchFreesound,
	freesoundSource,
	licenseName,
	type WebSound,
} from "@/sounds/freesound";
import type { SoundPlayer } from "@/sounds/use-sound-player";
import { cn } from "@/utils/ui";

export function SoundRow({
	id,
	name,
	seconds,
	about,
	player,
	onPlay,
	onAdd,
	saved,
	onSave,
}: {
	id: string;
	name: string;
	seconds: number;
	about: string;
	player: SoundPlayer;
	onPlay: () => void;
	onAdd: () => void;
	saved?: boolean;
	onSave?: () => void;
}) {
	const isPlaying = player.playingId === id;
	const isAdding = player.addingId === id;
	return (
		<li className="flex items-center gap-2 pr-1">
			<Button
				variant="ghost"
				size="icon"
				aria-label={`${isPlaying ? "Stop" : "Preview"} ${name}`}
				onClick={onPlay}
				className="bg-accent shrink-0"
			>
				<HugeiconsIcon icon={isPlaying ? PauseIcon : PlayIcon} />
			</Button>
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-medium" title={name}>
					{name}
				</p>
				<p className="text-muted-foreground text-xs">{seconds.toFixed(2)} s</p>
				<p className="text-muted-foreground mt-0.5 text-xs">{about}</p>
			</div>
			<Button
				variant="ghost"
				size="icon"
				aria-label={`Add ${name} to timeline`}
				title="Add to timeline"
				disabled={player.addingId !== null}
				aria-busy={isAdding}
				onClick={onAdd}
				className="text-muted-foreground hover:text-foreground shrink-0"
			>
				{isAdding ? (
					<Spinner className="size-4" />
				) : (
					<HugeiconsIcon icon={PlusSignIcon} />
				)}
			</Button>
			{onSave && (
				<Button
					variant="ghost"
					size="icon"
					aria-label={saved ? `Remove ${name} from saved` : `Save ${name}`}
					title={saved ? "Remove from saved" : "Save sound"}
					onClick={onSave}
					className={cn(
						"shrink-0",
						saved ? "text-red-500 hover:text-red-600" : "text-muted-foreground",
					)}
				>
					<HugeiconsIcon
						icon={FavouriteIcon}
						className={cn(saved && "fill-current")}
					/>
				</Button>
			)}
		</li>
	);
}

/** A sound from Freesound, in the web results or in Saved. */
export function WebSoundRow({
	sound,
	player,
	saved,
	onSave,
}: {
	sound: WebSound;
	player: SoundPlayer;
	saved: boolean;
	onSave: () => void;
}) {
	const id = `freesound-${sound.id}`;
	return (
		<SoundRow
			id={id}
			name={sound.name}
			seconds={sound.duration}
			about={`${sound.username} · ${licenseName(sound.license)}`}
			player={player}
			onPlay={() => player.toggle(id, sound.previewUrl ?? "")}
			onAdd={() =>
				void player.add(id, () => fetchFreesound(sound), freesoundSource(sound))
			}
			saved={saved}
			onSave={onSave}
		/>
	);
}
