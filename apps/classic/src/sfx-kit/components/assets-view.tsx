"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import {
	MORE_SOUND_CATEGORIES,
	soundsInCategory,
	startersFirst,
} from "@/openfilm-library/audio-groups";
import {
	libraryFileUrl,
	librarySource,
	loadAudio,
	searchLibrary,
} from "@/openfilm-library/catalogue";
import { fetchLibraryAudio } from "@/openfilm-library/fetch-audio";
import type { LibraryAudio } from "@/openfilm-library/types";
import type { MediaAssetData } from "@/services/storage/types";
import { searchSfxKit, sfxAudioUrl, sfxCategories } from "@/sfx-kit/catalogue";
import { SoundRow } from "@/sounds/components/sound-row";
import { WebSounds } from "@/sounds/components/web-sounds";
import { useSoundPlayer } from "@/sounds/use-sound-player";

const PAGE = 60;
const categories = [...sfxCategories, ...MORE_SOUND_CATEGORIES];

interface Sound {
	id: string;
	name: string;
	seconds: number;
	about: string;
	url: string;
	file: () => Promise<File>;
	source?: MediaAssetData["source"];
}

/** The SFX Kit sounds that match, then the library's; a name with the word comes first. */
function findSounds(library: LibraryAudio[], query: string, category: string) {
	const wanted = ` ${query.toLowerCase().trim()}`;
	const named = ({ name }: Sound) => ` ${name.toLowerCase()}`.includes(wanted);
	const found = [
		...searchSfxKit(query, category).map(
			(sound): Sound => ({
				id: sound.id,
				name: sound.name,
				seconds: sound.duration,
				about: `Use for: ${sound.useFor}`,
				url: sfxAudioUrl(sound),
				file: async () => {
					const response = await fetch(sfxAudioUrl(sound), {
						signal: AbortSignal.timeout(15000),
					});
					if (!response.ok) throw new Error("Could not download this sound.");
					return new File([await response.blob()], `${sound.name}.wav`, {
						type: "audio/wav",
					});
				},
			}),
		),
		...searchLibrary(soundsInCategory(library, category), query).map(
			(sound): Sound => ({
				id: sound.id,
				name: sound.name,
				seconds: sound.seconds,
				about: [sound.loop && "loops", ...sound.tags.slice(0, 4)]
					.filter(Boolean)
					.join(", "),
				url: libraryFileUrl(sound.sha256),
				file: () => fetchLibraryAudio(sound),
				source: librarySource(sound),
			}),
		),
	];
	return found.sort((a, b) => Number(named(b)) - Number(named(a)));
}

export function SfxKitView() {
	const [query, setQuery] = useState("");
	const [category, setCategory] = useState("all");
	const player = useSoundPlayer();
	const [library, setLibrary] = useState<LibraryAudio[]>([]);
	const [count, setCount] = useState(PAGE);
	const words = query.trim();
	const sounds = findSounds(library, query, category === "all" ? "" : category);

	useEffect(() => {
		let active = true;
		loadAudio("sound").then(
			(loaded) => active && setLibrary(startersFirst(loaded)),
			() => toast.error("Could not open the whole list of sounds."),
		);
		return () => {
			active = false;
		};
	}, []);

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<div className="flex shrink-0 flex-col gap-2">
				<Input
					aria-label="Search sound effects"
					placeholder="Search sound effects"
					value={query}
					onChange={({ currentTarget }) => {
						player.stop();
						setQuery(currentTarget.value);
						setCount(PAGE);
					}}
				/>
				<Select
					value={category}
					onValueChange={(value) => {
						player.stop();
						setCategory(value);
						setCount(PAGE);
					}}
				>
					<SelectTrigger aria-label="SFX category" className="w-full">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						<SelectItem value="all">All categories</SelectItem>
						{categories.map(({ id, title }) => (
							<SelectItem key={id} value={id}>
								{title}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
				<p role="status" className="text-muted-foreground text-xs">
					{sounds.length.toLocaleString("en")}{" "}
					{sounds.length === 1 ? "sound" : "sounds"}
				</p>
			</div>
			<ScrollArea className="min-h-0 flex-1">
				<ul className="flex flex-col gap-2" aria-label="Sound effects">
					{sounds.slice(0, count).map((sound) => (
						<SoundRow
							key={sound.id}
							id={sound.id}
							name={sound.name}
							seconds={sound.seconds}
							about={sound.about}
							player={player}
							onPlay={() => player.toggle(sound.id, sound.url)}
							onAdd={() => void player.add(sound.id, sound.file, sound.source)}
						/>
					))}
				</ul>
				{sounds.length > count && (
					<Button
						variant="outline"
						size="sm"
						className="mt-2 w-full"
						onClick={() => setCount((value) => value + PAGE)}
					>
						Show more
					</Button>
				)}
				{sounds.length === 0 && (
					<p className="text-muted-foreground text-sm">
						No matching sound effects.
					</p>
				)}
				{words && <WebSounds key={words} words={words} player={player} />}
			</ScrollArea>
		</div>
	);
}
