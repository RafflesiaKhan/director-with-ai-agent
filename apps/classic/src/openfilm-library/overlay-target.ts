import type { SceneTracks } from "@/timeline";
import type { MediaTime } from "@/wasm";

interface Span {
	startTime: MediaTime;
	duration: MediaTime;
}
const overlaps = (a: Span, b: Span) =>
	a.startTime < b.startTime + b.duration &&
	b.startTime < a.startTime + a.duration;

/** Clips that would lie over an earlier one of the same batch are left out. */
export function separateSpans<T extends Span>(spans: T[]): T[] {
	const kept: T[] = [];
	for (const span of [...spans].sort((a, b) => a.startTime - b.startTime))
		if (!kept.some((other) => overlaps(other, span))) kept.push(span);
	return kept;
}

/**
 * Where something laid over the video goes: above every picture but under the words, so a
 * transition covers its cut and captions stay readable.
 */
export function overlayTarget(
	tracks: Pick<SceneTracks, "overlay">,
	spans: Span[],
): { trackId: string } | { newTrackIndex: number } {
	const top = tracks.overlay.findIndex((track) => track.type !== "text");
	const index = top === -1 ? tracks.overlay.length : top;
	const track = tracks.overlay[index];
	const free =
		track?.type === "video" &&
		!track.elements.some((element) =>
			spans.some((span) => overlaps(element, span)),
		);
	return free ? { trackId: track.id } : { newTrackIndex: index };
}
