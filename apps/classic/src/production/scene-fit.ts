/** A clip's place on the timeline, in seconds. */
export type FitSpan = {
	id: string;
	trackId: string;
	start: number;
	duration: number;
};

export type SceneToFit = {
	name: string;
	clip: FitSpan;
	/** The scene's voiceover clip and where its speech ends, in seconds from the clip's start. */
	voice?: FitSpan & { speechEnd: number };
};

/** Silence kept after the last spoken word before the next scene starts. */
export const FIT_TAIL_SECONDS = 0.4;
const MIN_SCENE_SECONDS = 1;
const round = (seconds: number) => Math.round(seconds * 1000) / 1000;

/**
 * Plans fitting every scene to its voiceover: each voiced scene ends a short pause
 * after its last spoken word, and later scenes and their voiceovers move by the
 * accumulated change, so gaps between scenes are kept. Any other clip that overlaps
 * the scenes is refused, because it would no longer line up.
 */
export function planSceneFit({
	scenes,
	others,
	tail = FIT_TAIL_SECONDS,
}: {
	scenes: SceneToFit[];
	others: { name: string; start: number; duration: number }[];
	tail?: number;
}) {
	const ordered = [...scenes].sort((a, b) => a.clip.start - b.clip.start);
	if (!ordered.some((scene) => scene.voice))
		throw new Error("No scene has a placed voiceover yet.");
	const firstStart = ordered[0].clip.start;
	const blocking = others.filter(
		(clip) => clip.start + clip.duration > firstStart + 0.001,
	);
	if (blocking.length)
		throw new Error(
			`Fit scenes before adding captions, shots or other clips: undo or delete ${blocking
				.slice(0, 3)
				.map((clip) => `“${clip.name}”`)
				.join(
					", ",
				)}${blocking.length > 3 ? ` and ${blocking.length - 3} more` : ""}, fit, then add them again.`,
		);
	let shift = 0;
	const moves: { id: string; trackId: string; start: number }[] = [];
	const resizes: { id: string; trackId: string; duration: number }[] = [];
	const changes: { name: string; before: number; after: number }[] = [];
	for (const scene of ordered) {
		const { clip, voice } = scene;
		if (shift !== 0) {
			moves.push({
				id: clip.id,
				trackId: clip.trackId,
				start: round(clip.start + shift),
			});
			if (voice)
				moves.push({
					id: voice.id,
					trackId: voice.trackId,
					start: round(voice.start + shift),
				});
		}
		if (!voice) continue;
		const spoken =
			voice.start - clip.start + Math.min(voice.speechEnd, voice.duration);
		const after = round(Math.max(MIN_SCENE_SECONDS, spoken + tail));
		if (Math.abs(after - clip.duration) < 0.05) continue;
		resizes.push({ id: clip.id, trackId: clip.trackId, duration: after });
		changes.push({ name: scene.name, before: round(clip.duration), after });
		shift += after - clip.duration;
	}
	if (changes.length === 0)
		throw new Error("Every scene already fits its voiceover.");
	return { moves, resizes, changes, shift: round(shift) };
}
