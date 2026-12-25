import { expect, test } from "bun:test";
import {
	gainToDecibels,
	parseHyperframesLayout,
	planAudioLanes,
} from "./layout";

const html = `<!doctype html><html><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="86.35" data-fps="30" data-width="1920" data-height="1080">
  <div id="stage" class="clip" data-composition-id="stage" data-composition-src="compositions/stage.html" data-start="0" data-duration="86.35" data-track-index="1"></div>
  <audio id="voice-f01" class="clip" src="assets/audio/f01.wav" data-start="0.25" data-duration="4.503" data-track-index="3" data-volume="1">
  <audio id="music" class="clip" src="assets/audio/music-bed.wav" data-start="0" data-duration="86.35" data-volume="0.5" data-fade-in="0.6" data-track-index="4"></audio>
  <audio id="sfx-0" class="clip" src='assets/audio/pop.mp3' data-start="1.27" data-duration="0.7" data-volume="0.5" data-track-index="5">
  <audio id="sfx-2" class="clip" src="assets/audio/pop.mp3" data-start="10.21" data-duration="0.7" data-track-index="5">
</div></body></html>`;

test("reads the root composition and every audio clip in document order", () => {
	const layout = parseHyperframesLayout(html);
	expect(layout).toMatchObject({
		duration: 86.35,
		width: 1920,
		height: 1080,
	});
	expect(layout.audio).toEqual([
		{
			id: "voice-f01",
			src: "assets/audio/f01.wav",
			start: 0.25,
			duration: 4.503,
			volume: 1,
			track: 3,
		},
		{
			id: "music",
			src: "assets/audio/music-bed.wav",
			start: 0,
			duration: 86.35,
			volume: 0.5,
			track: 4,
			fadeIn: 0.6,
		},
		{
			id: "sfx-0",
			src: "assets/audio/pop.mp3",
			start: 1.27,
			duration: 0.7,
			volume: 0.5,
			track: 5,
		},
		{
			id: "sfx-2",
			src: "assets/audio/pop.mp3",
			start: 10.21,
			duration: 0.7,
			volume: 1,
			track: 5,
		},
	]);
});

test("rejects a project without a root composition", () => {
	expect(() => parseHyperframesLayout("<div></div>")).toThrow(
		"root composition",
	);
});

test("rejects audio that points outside the project's assets", () => {
	for (const src of [
		"../secret.wav",
		"assets/../../secret.wav",
		"/etc/passwd",
		"https://example.com/a.wav",
	]) {
		expect(() =>
			parseHyperframesLayout(
				`<div data-composition-id="main" data-duration="5" data-width="1920" data-height="1080"><audio id="a" src="${src}" data-start="0" data-duration="1"></div>`,
			),
		).toThrow("outside the project");
	}
});

test("rejects audio without an id or valid timing", () => {
	const wrap = (audio: string) =>
		`<div data-composition-id="main" data-duration="5" data-width="1920" data-height="1080">${audio}</div>`;
	expect(() =>
		parseHyperframesLayout(
			wrap('<audio src="assets/a.wav" data-start="0" data-duration="1">'),
		),
	).toThrow("id");
	expect(() =>
		parseHyperframesLayout(
			wrap(
				'<audio id="a" src="assets/a.wav" data-start="0" data-duration="0">',
			),
		),
	).toThrow("timing");
	expect(() =>
		parseHyperframesLayout(
			wrap('<audio id="a" src="assets/a.wav" data-start="6">'),
		),
	).toThrow("timing");
});

test("audio without data-duration runs from its start to the end of the video", () => {
	const layout = parseHyperframesLayout(
		`<div data-composition-id="main" data-duration="39.7" data-width="1920" data-height="1080">
		<audio id="sfx-whoosh" class="clip" src="assets/audio/whoosh.wav" data-start="7.7" data-track-index="4" data-volume="0.5"></audio></div>`,
	);
	expect(layout.audio[0]?.start).toBe(7.7);
	expect(layout.audio[0]?.duration).toBeCloseTo(32);
});

test("puts each kind of sound on its own track and splits overlapping clips", () => {
	const clip = (
		id: string,
		track: number,
		start: number,
		duration: number,
	) => ({
		id,
		src: "assets/a.wav",
		start,
		duration,
		volume: 1,
		track,
	});
	const lanes = planAudioLanes([
		clip("sfx-2", 5, 1.5, 1),
		clip("voice-f02", 4, 5, 2),
		clip("sfx-1", 5, 1, 1),
		clip("voice-f01", 3, 0, 5),
		clip("sfx-3", 5, 2, 1),
		clip("music", 6, 0, 8),
	]);
	expect(lanes.map((lane) => lane.map(({ id }) => id))).toEqual([
		["voice-f01", "voice-f02"],
		["sfx-1", "sfx-3"],
		["sfx-2"],
		["music"],
	]);
});

test("sounds without a set length share a track once cut to their files", () => {
	const { audio } = parseHyperframesLayout(
		`<div data-composition-id="main" data-duration="40" data-width="1920" data-height="1080">
		<audio id="sfx-1" src="assets/a.wav" data-start="2"></audio>
		<audio id="sfx-2" src="assets/a.wav" data-start="9"></audio>
		<audio id="sfx-3" src="assets/a.wav" data-start="30" data-duration="0.5"></audio></div>`,
	);
	const lanes = planAudioLanes(audio, () => 1);
	expect(lanes).toHaveLength(1);
	expect(lanes[0]?.map(({ duration }) => duration)).toEqual([1, 1, 0.5]);
});

test("converts HyperFrames linear gain to the editor's decibels", () => {
	expect(gainToDecibels(1)).toBe(0);
	expect(gainToDecibels(0.5)).toBeCloseTo(-6.02, 2);
	expect(gainToDecibels(0)).toBe(-60);
	expect(gainToDecibels(100)).toBe(20);
});
