import { voiceoverOverflow } from "./voiceover-plan";

export function reviewSceneTiming(
	sceneSeconds: number | undefined,
	audioSeconds: number | undefined,
) {
	if (sceneSeconds === undefined)
		return {
			warning: true,
			message:
				"The linked scene clip is missing or changed. Timing cannot be reviewed.",
		};
	if (!Number.isFinite(sceneSeconds) || sceneSeconds <= 0)
		return {
			warning: true,
			message:
				"The live scene has no valid duration. Timing cannot be reviewed.",
		};
	const visual = `Live scene ${sceneSeconds.toFixed(2)}s`;
	if (audioSeconds === undefined)
		return {
			warning: false,
			message: `${visual} · No measured audio source available.`,
		};
	let overflow: number;
	try {
		overflow = voiceoverOverflow(audioSeconds, sceneSeconds);
	} catch (cause) {
		return {
			warning: true,
			message: `${visual} · ${cause instanceof Error ? cause.message : "Audio timing could not be reviewed."}`,
		};
	}
	if (overflow > 0)
		return {
			warning: true,
			message: `${visual} · Measured audio ${audioSeconds.toFixed(2)}s runs ${overflow.toFixed(2)}s past the scene. It is placed in full and overlaps the next scene until you adjust the scene length.`,
		};
	const remaining = sceneSeconds - audioSeconds;
	return {
		warning: false,
		message: `${visual} · Measured audio source ${audioSeconds.toFixed(2)}s · ${remaining.toFixed(2)}s remaining after speech if placed at scene start.`,
	};
}
