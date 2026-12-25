import type { LibraryAudio } from "./types";

/** Which tags bring a library sound into one of the editor's own sound categories. */
export const SOUND_CATEGORY_TAGS: Record<string, string[]> = {
	whooshes: ["whoosh", "transition"],
	"risers-and-fallers": ["riser"],
	impacts: ["impact"],
	"booms-and-bass": ["drop", "explosion"],
	pops: ["pop", "bubble-pop"],
	interface: ["ui", "click"],
	keyboard: ["typing"],
	foley: ["foley"],
	"everyday-props": ["door", "camera"],
	shimmers: ["chime", "bells", "magic"],
	"logo-stings": ["sting", "intro", "outro", "logo"],
	time: ["clock"],
	digital: ["tech", "tech-sound", "glitch"],
	cartoon: ["cartoon"],
	paper: ["paper"],
	people: ["crowd", "footsteps", "heartbeat"],
	water: ["water", "rain"],
	nature: ["nature", "weather", "wind", "animals"],
	city: ["city", "vehicle"],
};

/** Categories the editor did not have before. */
export const MORE_SOUND_CATEGORIES = [
	{ id: "cartoon", title: "Cartoon" },
	{ id: "paper", title: "Paper and pages" },
	{ id: "people", title: "People and steps" },
	{ id: "water", title: "Water and rain" },
	{ id: "nature", title: "Nature and weather" },
	{ id: "city", title: "City and vehicles" },
];

export function soundsInCategory(items: LibraryAudio[], category: string) {
	if (!category) return items;
	const tags = SOUND_CATEGORY_TAGS[category] ?? [];
	return items.filter((item) => item.tags.some((tag) => tags.includes(tag)));
}

/** Shown first, so nobody starts from a random one. Picked by name, loudness and length. */
export const STARTER_AUDIO: Record<LibraryAudio["kind"], string[]> = {
	sound: [
		"sound/whoosh",
		"sound/clean-cinematic-whoosh-32c7b9",
		"sound/cinematic-whip-pan-whoosh-f6acf3",
		"sound/click-2",
		"sound/notify",
		"sound/email-notification-ding-926c04",
		"sound/soft-cinematic-riser-56c3f1",
		"sound/boom",
		"sound/deep-sub-bass-boom-9fe359",
		"sound/shutter",
		"sound/cash-register-ping-bfa432",
		"sound/record-scratch-stop-c362b1",
		"sound/heartbeat-2",
		"sound/theatre-applause-warm-ded698",
	],
	music: [
		"music/americana-road-trip-357eee",
		"music/hopeful-ambient-pads-348bc0",
		"music/cafe-tape-piano-8646df",
		"music/minimal-corporate-piano-d3e65c",
		"music/confident-minimal-tech-groove-52a6fa",
		"music/minimal-product-launch-pads-c52fb2",
		"music/curious-documentary-piano-2a9665",
		"music/rising-piano-hope-4778b6",
		"music/layered-world-percussion-4b04d9",
		"music/awe-filled-space-pads-33a93d",
	],
};

export function startersFirst(items: LibraryAudio[]) {
	const [first] = items;
	if (!first) return items;
	const starters = STARTER_AUDIO[first.kind];
	return [
		...starters.flatMap((id) => items.find((item) => item.id === id) ?? []),
		...items.filter(({ id }) => !starters.includes(id)),
	];
}
