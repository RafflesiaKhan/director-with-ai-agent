import { VOLUME_DB_MAX, VOLUME_DB_MIN } from "./audio-constants";

/** Clip volume is stored in dB; the simple slider shows it as a percentage of the clip's own level. */
export function percentToDb(percent: number): number {
	if (percent <= 0) return VOLUME_DB_MIN;
	const db = 20 * Math.log10(percent / 100);
	return Math.min(
		VOLUME_DB_MAX,
		Math.max(VOLUME_DB_MIN, Math.round(db * 10) / 10),
	);
}

export function dbToPercent(db: number): number {
	if (db <= VOLUME_DB_MIN) return 0;
	return Math.round(100 * 10 ** (db / 20));
}
