/** The speed slider is logarithmic with 1x in the middle, so slow and fast get equal room. */
const SLOWEST = 0.1;
const FASTEST = 5;
export const SPEED_SLIDER_MAX = 1000;
const MIDDLE = SPEED_SLIDER_MAX / 2;

export function positionToRate(position: number): number {
	const rate =
		position <= MIDDLE
			? SLOWEST ** ((MIDDLE - position) / MIDDLE)
			: FASTEST ** ((position - MIDDLE) / MIDDLE);
	// Tidy steps: hundredths below 1x, twentieths above.
	const step = rate < 1 ? 0.01 : 0.05;
	return Number((Math.round(rate / step) * step).toFixed(2));
}

export function rateToPosition(rate: number): number {
	const clamped = Math.min(FASTEST, Math.max(SLOWEST, rate));
	const position = Math.round(
		clamped <= 1
			? MIDDLE - (MIDDLE * Math.log(clamped)) / Math.log(SLOWEST)
			: MIDDLE + (MIDDLE * Math.log(clamped)) / Math.log(FASTEST),
	);
	return position + 0; // normalises -0 to 0
}
