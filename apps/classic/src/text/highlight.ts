/** Splits a character range of wrapped text (lines joined by one "\n") into per-line pieces. */
export function highlightSegments(lines: string[], start: number, end: number) {
	const pieces: { line: number; from: number; to: number }[] = [];
	let offset = 0;
	lines.forEach((line, index) => {
		const from = Math.max(start, offset) - offset;
		const to = Math.min(end, offset + line.length) - offset;
		if (to > from) pieces.push({ line: index, from, to });
		offset += line.length + 1;
	});
	return pieces;
}
