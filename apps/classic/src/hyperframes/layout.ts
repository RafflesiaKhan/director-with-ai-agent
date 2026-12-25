import { VOLUME_DB_MAX, VOLUME_DB_MIN } from "@/timeline/audio-constants";

export interface HyperframesAudioSource {
	provider: string;
	assetId: string;
	url: string;
	license: string;
	licenseUrl: string;
	creator?: string;
	attribution?: string;
}

export interface HyperframesAudioClip {
	id: string;
	src: string;
	start: number;
	duration: number;
	volume: number;
	track: number;
	fadeIn?: number;
	fadeOut?: number;
	source?: HyperframesAudioSource;
}

export interface HyperframesLayout {
	duration: number;
	width: number;
	height: number;
	audio: HyperframesAudioClip[];
}

function attributes(tag: string) {
	const result: Record<string, string> = {};
	for (const match of tag.matchAll(/([\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
		result[match[1].toLowerCase()] = match[2] ?? match[3];
	}
	return result;
}

export function isProjectAssetPath(path: string) {
	return (
		/^assets\/[\w./ -]+$/.test(path) &&
		!path.split("/").some((part) => part === ".." || part === "." || !part)
	);
}

function httpsUrl(value: unknown): value is string {
	try {
		return new URL(String(value)).protocol === "https:";
	} catch {
		return false;
	}
}

export function parseHyperframesSources(value: unknown) {
	const result: Record<string, HyperframesAudioSource> = {};
	if (!value || typeof value !== "object" || Array.isArray(value))
		return result;
	for (const [path, source] of Object.entries(value)) {
		if (!isProjectAssetPath(path) || !source || typeof source !== "object")
			continue;
		const item = source as Record<string, unknown>;
		if (
			typeof item.provider !== "string" ||
			typeof item.assetId !== "string" ||
			!httpsUrl(item.url) ||
			typeof item.license !== "string" ||
			!httpsUrl(item.licenseUrl) ||
			(item.creator !== undefined && typeof item.creator !== "string") ||
			(item.attribution !== undefined && typeof item.attribution !== "string")
		)
			continue;
		result[path] = item as unknown as HyperframesAudioSource;
	}
	return result;
}

// A HyperFrames project lists each sound as an <audio> clip in index.html;
// the stage itself is only available as rendered video.
export function parseHyperframesLayout(
	html: string,
	sources: Record<string, HyperframesAudioSource> = {},
): HyperframesLayout {
	const rootTag = html.match(/<[a-z]+\b[^>]*\bdata-composition-id\b[^>]*>/i);
	const root = rootTag ? attributes(rootTag[0]) : null;
	const duration = Number(root?.["data-duration"]);
	const width = Number(root?.["data-width"]);
	const height = Number(root?.["data-height"]);
	if (!(duration > 0 && width > 0 && height > 0)) {
		throw new Error("index.html has no root composition with a duration.");
	}

	const audio = [...html.matchAll(/<audio\b[^>]*>/gi)].map(([tag]) => {
		const a = attributes(tag);
		if (!a.id) throw new Error("An audio clip has no id.");
		if (!a.src || !isProjectAssetPath(a.src)) {
			throw new Error(`Audio "${a.id}" points outside the project's assets.`);
		}
		const start = Number(a["data-start"]);
		// Without data-duration the renderer plays the whole file; run it to the
		// end of the video here, and the import trims it to the file's length.
		const clipDuration =
			a["data-duration"] === undefined
				? duration - start
				: Number(a["data-duration"]);
		if (!(start >= 0 && clipDuration > 0)) {
			throw new Error(`Audio "${a.id}" has no valid timing.`);
		}
		const volume = Number(a["data-volume"] ?? 1);
		return {
			id: a.id,
			src: a.src,
			start,
			duration: clipDuration,
			volume: volume >= 0 ? volume : 1,
			track: Number(a["data-track-index"]) || 0,
			...(Number(a["data-fade-in"]) > 0
				? { fadeIn: Number(a["data-fade-in"]) }
				: {}),
			...(Number(a["data-fade-out"]) > 0
				? { fadeOut: Number(a["data-fade-out"]) }
				: {}),
			...(sources[a.src] ? { source: sources[a.src] } : {}),
		};
	});

	return { duration, width, height, audio };
}

// One editor track per kind of sound (voice-f01, sfx-3, music): numbering is
// dropped from the id. Clips of one kind that overlap spill onto an extra lane,
// because an editor track cannot hold overlaps. Clips are first cut to their
// file's length, so one without a set duration does not seem to overlap.
const soundKind = (id: string) => id.replace(/[-_]?[a-z]?\d+$/i, "") || id;

export function planAudioLanes(
	clips: HyperframesAudioClip[],
	fileSeconds: (src: string) => number = () => Number.POSITIVE_INFINITY,
) {
	const lanes: { kind: string; end: number; clips: HyperframesAudioClip[] }[] =
		[];
	const ordered = clips
		.map((clip) => ({
			...clip,
			duration: Math.min(clip.duration, fileSeconds(clip.src)),
		}))
		.sort((a, b) => a.track - b.track || a.start - b.start);
	for (const clip of ordered) {
		const kind = soundKind(clip.id);
		let lane = lanes.find(
			(candidate) => candidate.kind === kind && candidate.end <= clip.start,
		);
		if (!lane) {
			lane = { kind, end: 0, clips: [] };
			lanes.push(lane);
		}
		lane.clips.push(clip);
		lane.end = clip.start + clip.duration;
	}
	return lanes.map((lane) => lane.clips);
}

export function gainToDecibels(gain: number) {
	if (gain <= 0) return VOLUME_DB_MIN;
	const decibels = 20 * Math.log10(gain);
	return Math.min(VOLUME_DB_MAX, Math.max(VOLUME_DB_MIN, decibels)) + 0;
}
