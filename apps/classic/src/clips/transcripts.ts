// Plan 32 · K1: transcribe one project video or audio in the browser, in the background.
// A Director tool must answer within seconds and a long recording takes minutes, so the
// first read starts the job and later reads return its progress or the finished phrases.
import type { MediaAsset } from "@/media/types";
import { toPhrases, type Phrase } from "./find-moment";

export const MAX_TRANSCRIBE_SECONDS = 60 * 60;
const cacheKey = (assetId: string) => `opencut-transcript-v1:${assetId}`;

export type TranscriptState =
	| { status: "ready"; phrases: Phrase[] }
	| { status: "transcribing"; step: string; progress: number }
	| { status: "failed"; error: string };

const jobs = new Map<string, TranscriptState>();
let running: string | null = null;

function cached(assetId: string): Phrase[] | null {
	try {
		const raw = localStorage.getItem(cacheKey(assetId));
		return raw ? (JSON.parse(raw) as Phrase[]) : null;
	} catch {
		return null;
	}
}

async function transcribe(asset: MediaAsset) {
	const set = (state: TranscriptState) => jobs.set(asset.id, state);
	running = asset.id;
	try {
		set({ status: "transcribing", step: "Preparing audio", progress: 0 });
		const [{ decodeAudioToFloat32 }, { DEFAULT_TRANSCRIPTION_SAMPLE_RATE }] =
			await Promise.all([
				import("@/media/audio"),
				import("@/transcription/audio"),
			]);
		const { samples } = await decodeAudioToFloat32({
			audioBlob: asset.file,
			sampleRate: DEFAULT_TRANSCRIPTION_SAMPLE_RATE,
		});
		const { transcriptionService } = await import(
			"@/services/transcription/service"
		);
		const result = await transcriptionService.transcribe({
			audioData: samples,
			onProgress: ({ status, progress }) =>
				set({
					status: "transcribing",
					step: status === "loading-model" ? "Loading Whisper" : "Transcribing",
					progress: Math.round(progress),
				}),
		});
		const phrases = toPhrases(result.segments);
		try {
			localStorage.setItem(cacheKey(asset.id), JSON.stringify(phrases));
		} catch {
			// A full storage only loses the cache; the transcript still works this session.
		}
		set({ status: "ready", phrases });
	} catch (cause) {
		set({
			status: "failed",
			error: cause instanceof Error ? cause.message : "Transcription failed.",
		});
	} finally {
		running = null;
	}
}

/** The asset's transcript, starting a background job when there is none yet. */
export function transcriptOf(asset: MediaAsset): TranscriptState {
	const job = jobs.get(asset.id);
	if (job && job.status !== "failed") return job;
	const saved = cached(asset.id);
	if (saved) {
		const ready = { status: "ready", phrases: saved } as const;
		jobs.set(asset.id, ready);
		return ready;
	}
	if (asset.type === "image")
		return { status: "failed", error: "Images have no speech." };
	if ((asset.duration ?? 0) > MAX_TRANSCRIBE_SECONDS)
		return {
			status: "failed",
			error: "Recordings over 60 minutes are not transcribed in the browser.",
		};
	if (running && running !== asset.id)
		return {
			status: "failed",
			error:
				"Another recording is being transcribed. Ask again when it is done.",
		};
	const started = {
		status: "transcribing",
		step: "Starting",
		progress: 0,
	} as const;
	jobs.set(asset.id, started);
	void transcribe(asset);
	return started;
}
