import { expect, test } from "bun:test";

// Runs in its own process: the real timeline, scene and command managers need browser
// WASM stubbed, and `mock.module` would leak into other test files.
const script = `
import { mock } from "bun:test";
import { strict as assert } from "node:assert";
const T = 120000, noop = () => {};
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => T, applyEffectPasses: noop, applyMaskFeather: noop, formatTimecode: () => "",
	getCompositorCanvas: noop, getLastFrameProfile: noop, initCompositor: noop, initializeGpu: noop,
	lastFrameTime: noop, mediaTimeFromSeconds: noop, mediaTimeToSeconds: noop, parseTimecode: noop,
	releaseTexture: noop, renderFrame: noop, resizeCompositor: noop, roundToFrame: noop,
	snappedSeekTime: noop, uploadTexture: noop,
}));
mock.module("@/wasm", () => ({
	TICKS_PER_SECOND: T, ZERO_MEDIA_TIME: 0,
	mediaTimeFromSeconds: ({ seconds }) => Math.round(seconds * T),
	mediaTimeToSeconds: ({ time }) => time / T,
	roundMediaTime: ({ time }) => Math.round(time),
	maxMediaTime: ({ a, b }) => Math.max(a, b), minMediaTime: ({ a, b }) => Math.min(a, b),
	addMediaTime: ({ a, b }) => a + b, subMediaTime: ({ a, b }) => a - b,
	mediaTime: ({ ticks }) => ticks,
	clampMediaTime: ({ time, min, max }) => Math.min(Math.max(time, min), max),
	roundFrameTime: ({ time }) => time, roundFrameTicks: ({ time }) => time,
	snapSeekMediaTime: ({ time }) => time, lastFrameMediaTime: ({ duration }) => duration,
	parseMediaTimecode: () => 0,
}));
mock.module("@/subtitles/build-subtitle-text-element", () => ({
	buildSubtitleTextElement: ({ caption }) => ({
		type: "text", name: caption.text, content: caption.text,
		startTime: Math.round(caption.startTime * T), duration: Math.round(caption.duration * T),
		trimStart: 0, trimEnd: 0, opacity: 1,
		transform: { scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 },
	}),
}));
mock.module("@/director/library-audio-download", () => ({
	downloadLibraryAudio: async (sound) => { downloaded.push(sound.id); onDownload(); return new File([], sound.id + ".mp3"); },
	libraryAudioSource: (sound, provider) => ({ provider: provider === "openverse" ? "Openverse" : provider, assetId: sound.id }),
}));
mock.module("@/services/storage/service", () => ({
	storageService: { saveMediaAsset: async () => {}, deleteMediaAsset: async () => {}, isQuotaExceededError: () => false },
}));
mock.module("@/media/processing", () => ({
	processMediaAssets: async ({ files }) => files.map((file) => file.name.endsWith(".webm")
		? { type: "video", name: file.name, duration: 2 }
		: { type: "audio", name: file.name, duration: file.name.startsWith("m1") ? 5 : 0.3 }),
}));
const rendered = [];
globalThis.fetch = async (url, init) => {
	assert.equal(url, "/api/hyperframes/overlay");
	const body = JSON.parse(init.body);
	rendered.push(body);
	return new Response(new Blob(["webm"]), { headers: { "Content-Type": "video/webm", "X-Overlay-Key": "key-" + body.block } });
};
let project, failMedia = false, onDownload = noop;
const downloaded = [];
const assets = [{ id: "sfx", type: "audio", duration: 0.25, source: { provider: "sfx-kit", assetId: "whoosh-fast-hard" } }];
const editor = {
	project: { getActive: () => project, getActiveOrNull: () => project, setActiveProject: ({ project: next }) => { project = next; }, ratchetFpsForImportedMedia: () => null },
	media: { getAssets: () => assets, setAssets: () => { if (failMedia) throw new Error("disk full"); } },
	save: { markDirty: noop },
	selection: { getSnapshot: () => ({}), restoreSnapshot: noop, applySelectionPatch: () => ({}) },
};
mock.module("@/core", () => ({ EditorCore: { getInstance: () => editor } }));
const { TimelineManager } = await import("./src/core/managers/timeline-manager");
const { ScenesManager } = await import("./src/core/managers/scenes-manager");
const { CommandManager } = await import("./src/core/managers/commands");
editor.timeline = new TimelineManager(editor);
editor.scenes = new ScenesManager(editor);
editor.command = new CommandManager(editor);
const { applyEditPlan } = await import("./src/editing/apply");
const { saveDraftVersion } = await import("./src/production/project-draft");

const production = saveDraftVersion(undefined, {
	expectedVersion: null,
	brief: { topic: "T", audience: "A", intent: "S", targetSeconds: 20, language: "English", ratio: "9:16", audioMode: "narrator" },
	arc: "x", notes: "",
	scenes: [{ id: null, name: "One", narration: "Hello there", speaker: "Narrator", visual: "v", setting: "s", characters: [], media: "still", motion: "", seconds: 20 }],
});
const first = production.drafts[0].scenes[0], sceneId = first.id;
production.drafts[0].scenes[0] = {
	...first, elementId: "scene-clip",
	voiceover: {
		assetId: "voice", elementId: "voice-clip", seconds: 18, text: "Hello there",
		segmentIds: first.narrationSegmentIds, provider: "gemini", engine: "e", voice: "v",
		words: Array.from({ length: 60 }, (_, i) => ({ word: "w" + i, start: i * 0.3, end: i * 0.3 + 0.25 })),
	},
};
production.drafts[0].editPlan = {
	version: 1,
	edits: [
		{ id: "cap", kind: "captions", treatment: "slam", enabled: true, why: "" },
		{ id: "hook", kind: "hook", sceneId, text: "HOOK", enabled: true, why: "" },
		{ id: "emp", kind: "emphasis", sceneId, wordIndex: 10, enabled: true, why: "" },
		{ id: "zp", kind: "zoom-punch", sceneId, wordIndex: 20, enabled: true, why: "" },
		{ id: "snd", kind: "sound", sceneId, sound: "whoosh-fast-hard", wordIndex: 30, enabled: true, why: "" },
		{ id: "card", kind: "card", sceneId, wordIndex: 12, text: "Your brain on feeds", enabled: true, why: "" },
		{ id: "call", kind: "callout", sceneId, wordIndex: 25, lastWord: 27, text: "That's you", block: "lt-soft-pill", enabled: true, why: "" },
		{
			id: "mus", kind: "music", enabled: true, why: "",
			music: { id: "m1", provider: "openverse", title: "Calm", creator: "C", url: "https://e.com/m1", audioUrl: "https://e.com/m1.mp3", license: "CC0", licenseUrl: "https://e.com/cc0", attribution: "Calm by C" },
		},
	],
};
const clip = (id, type, start, seconds) => ({
	id, type, name: id, startTime: start * T, duration: seconds * T, trimStart: 0, trimEnd: 0,
	opacity: 1, mediaId: "m", sourceType: "upload", volume: 0,
	transform: { scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 },
});
project = { metadata: { id: "p" }, settings: { canvasSize: { width: 1080, height: 1920 } }, production, scenes: [] };
editor.scenes.setScenes({
	activeSceneId: "scene",
	scenes: [{ id: "scene", name: "Main", bookmarks: [], tracks: {
		overlay: [{ id: "user-text", type: "text", name: "t", elements: [clip("user-title", "text", 0, 2)] }],
		main: { id: "main", type: "video", name: "main", elements: [clip("scene-clip", "image", 0, 20)] },
		audio: [{ id: "voice-track", type: "audio", name: "a", elements: [clip("voice-clip", "audio", 0, 18)] }],
	} }],
});

const notified = { timeline: 0, scenes: 0 };
editor.timeline.subscribe(() => notified.timeline++);
editor.scenes.subscribe(() => notified.scenes++);
const counted = async (step) => {
	notified.timeline = 0; notified.scenes = 0;
	await step();
	return { ...notified };
};
const tracks = () => JSON.stringify(editor.scenes.getActiveScene().tracks);
const draft = () => project.production.drafts[0];
const clips = () => {
	const all = editor.scenes.getActiveScene().tracks;
	return [...all.overlay, all.main, ...all.audio].reduce((sum, track) => sum + track.elements.length, 0);
};

const before = clips();
const apply1 = await counted(() => applyEditPlan(editor, draft()));
const afterFirst = tracks(), firstClips = clips();
assert.ok(firstClips > before + 60, "apply #1 adds the pass");
const musicClips = () => {
	const all = editor.scenes.getActiveScene().tracks;
	return all.audio.flatMap((track) => track.elements).filter((element) => element.volume === -20);
};
assert.deepEqual(downloaded.filter((id) => id === "m1"), ["m1"], "the music downloads once");
assert.deepEqual(rendered, [
	{ block: "hw-title", text: "Your brain on feeds", seconds: 2, width: 1080, height: 1920 },
	{ block: "lt-soft-pill", text: "That's you", seconds: 0.85, width: 1080, height: 1920 },
], "the card and callout render at the canvas size");
const overlayClips = () => editor.scenes.getActiveScene().tracks.overlay
	.filter((track) => track.type === "video").flatMap((track) => track.elements);
assert.deepEqual(overlayClips().map((element) => [element.name, element.startTime / T, element.duration / T]), [
	["Card: Your brain on feeds", 3.6, 2],
	["Callout: That's you", 7.5, 0.85],
], "both overlays sit on one video track at their words");
assert.equal(editor.scenes.getActiveScene().tracks.overlay.findIndex((track) => track.type === "video"), 2, "the overlay track sits under the two new text tracks");
const overlayAssets = editor.scenes.getActiveScene().tracks.overlay.filter((track) => track.type === "video").flatMap((track) => track.elements).map((element) => element.mediaId);
assert.equal(new Set(overlayAssets).size, 2, "each overlay has its own new asset");
for (const request of rendered)
	assets.push({ id: "overlay-" + request.block, type: "video", duration: request.seconds, source: { provider: "HyperFrames", assetId: "key-" + request.block } });
rendered.length = 0;
assert.equal(musicClips().length, 1, "one music clip at -20 dB");
assert.equal(musicClips()[0].startTime, 0, "music starts with the first scene");
assert.equal(musicClips()[0].duration, 5 * T, "music is trimmed to the asset length");
assets.push({ id: "music-asset", type: "audio", duration: 5, source: { provider: "Openverse", assetId: "m1" } });
const apply2 = await counted(() => applyEditPlan(editor, draft()));
const afterSecond = tracks();
assert.equal(clips(), firstClips, "re-apply replaces the pass");
assert.deepEqual(downloaded.filter((id) => id === "m1"), ["m1"], "re-apply reuses the project's music asset");
assert.equal(musicClips().length, 1, "re-apply keeps one music clip");
assert.equal(musicClips()[0].mediaId, "music-asset", "the clip uses the existing asset");
assert.equal(rendered.length, 2, "re-apply asks the server again, which answers from its cache");
assert.deepEqual(overlayClips().map((element) => element.mediaId), ["overlay-hw-title", "overlay-lt-soft-pill"], "from the project's assets");
assert.notEqual(afterSecond, afterFirst, "re-apply creates new clips");
const undo = await counted(() => editor.command.undo());
assert.equal(tracks(), afterFirst, "undo restores apply #1 exactly");
assert.ok(JSON.stringify(project.scenes[0].tracks) === afterFirst, "the project holds the restored tracks");
const redo = await counted(() => editor.command.redo());
assert.equal(tracks(), afterSecond, "redo restores the re-apply exactly");
assert.ok(JSON.stringify(project.scenes[0].tracks) === afterSecond, "the project holds the redone tracks");

// A child that throws mid-pass (adding a newly downloaded sound) changes nothing.
project = { ...project, production: structuredClone(project.production) };
draft().editPlan.edits.push({ id: "snd2", kind: "sound", sceneId, sound: "whoosh-fast-medium", wordIndex: 40, enabled: true, why: "" });
const productionBefore = JSON.stringify(project.production), tracksBefore = tracks();
failMedia = true;
let caught;
const failed = await counted(() => applyEditPlan(editor, draft()).catch((error) => { caught = error; }));
assert.equal(caught?.message, "disk full", "the original error reaches the caller");
assert.equal(tracks(), tracksBefore, "the failed pass leaves the tracks as they were");
assert.ok(JSON.stringify(project.scenes[0].tracks) === tracksBefore, "the project holds the restored tracks");
assert.equal(JSON.stringify(project.production), productionBefore, "the failed pass leaves the production as it was");

// A project switch or a dropped plan during the download stops the pass before it starts.
failMedia = false;
const settled = project;
const rejection = async (change) => {
	onDownload = () => { project = change(settled); };
	const error = await applyEditPlan(editor, draft()).then(() => undefined, (cause) => cause);
	project = settled; onDownload = noop;
	assert.equal(tracks(), tracksBefore, "a stopped pass changes nothing");
	return error?.message;
};
assert.equal(
	await rejection((p) => ({ ...p, metadata: { id: "other" } })),
	"The project changed while sounds downloaded; nothing was changed.",
);
assert.equal(
	await rejection((p) => ({ ...p, production: { ...p.production, drafts: p.production.drafts.map(({ editPlan, ...rest }) => rest) } })),
	"There is no edit plan for this draft.",
);
// A sound added to the plan during the downloads refuses the apply.
assert.equal(
	await rejection((p) => {
		const next = structuredClone(p.production);
		next.drafts[0].editPlan.edits.push({ id: "snd3", kind: "sound", sceneId, sound: "whoosh-fast-soft", wordIndex: 45, enabled: true, why: "" });
		return { ...p, production: next };
	}),
	"The edit plan changed while sounds downloaded; nothing was changed.",
);

// Unticking a transition and applying again gives the creator's edge keyframes back.
const { UpsertKeyframeCommand } = await import("./src/commands");
const { getElementKeyframes } = await import("./src/animation/keyframe-query");
draft().scenes[0].shots = [{ id: "s2", kind: "new-image", firstWord: 50, lastWord: 59, text: "w50", visual: "v", elementId: "shot-b" }];
draft().editPlan.edits = [{ id: "tr", kind: "transition", sceneId, cutBefore: "s2", transition: "dip", enabled: true, why: "" }];
editor.scenes.setScenes({
	activeSceneId: "scene",
	scenes: [{ id: "scene", name: "Main", bookmarks: [], tracks: {
		overlay: [],
		main: { id: "main", type: "video", name: "main", elements: [clip("scene-clip", "image", 0, 20), clip("shot-b", "image", 20, 5)] },
		audio: [{ id: "voice-track", type: "audio", name: "a", elements: [clip("voice-clip", "audio", 0, 18)] }],
	} }],
});
for (const [time, value] of [[0, 0], [0.5, 1]])
	editor.command.execute({ command: new UpsertKeyframeCommand({ trackId: "main", elementId: "shot-b", propertyPath: "opacity", time: time * T, value, interpolation: "linear" }) });
const keysOf = (elementId) => getElementKeyframes({
	animations: editor.scenes.getActiveScene().tracks.main.elements.find((element) => element.id === elementId).animations,
}).map((key) => [key.propertyPath, key.time / T, key.value]).sort((a, b) => a[1] - b[1]);
const creatorKeys = JSON.stringify(keysOf("shot-b"));
const replacedOf = () => draft().editPlan.applied.replaced
	.map((key) => [key.elementId, key.propertyPath, key.time, key.value]).sort((a, b) => a[2] - b[2]);
const creatorReplaced = [["shot-b", "opacity", 0, 0], ["shot-b", "opacity", 0.5, 1]];
await applyEditPlan(editor, draft());
const dipped = JSON.stringify(keysOf("shot-b"));
assert.notEqual(dipped, creatorKeys, "the dip replaces the creator's In keyframes");
assert.deepEqual(replacedOf(), creatorReplaced, "the pass records what it replaced");
await applyEditPlan(editor, draft());
assert.equal(JSON.stringify(keysOf("shot-b")), dipped, "a still-ticked dip replaces the restored keyframes again");
assert.deepEqual(replacedOf(), creatorReplaced, "and records them again");
draft().editPlan.edits[0].enabled = false;
await applyEditPlan(editor, draft());
// Without the dip the still pushes in, so compare the creator's opacity keys alone.
assert.equal(JSON.stringify(keysOf("shot-b").filter((key) => key[0] === "opacity")), creatorKeys, "unticking the dip restores the creator's keyframes");
assert.ok(keysOf("shot-b").some((key) => key[0] === "transform.scaleX"), "and the still now pushes in");
assert.deepEqual(draft().editPlan.applied.replaced, [], "nothing is replaced any more");
assert.deepEqual(keysOf("scene-clip"), [], "the dip's Out is gone");
console.log(JSON.stringify({ apply1, apply2, undo, redo, failed }));
`;

test("apply, re-apply, undo, redo and a failed pass each change the timeline in one notified update", () => {
	const result = Bun.spawnSync([process.execPath, "-e", script], {
		cwd: process.cwd(),
	});
	const stderr = new TextDecoder().decode(result.stderr);
	expect(stderr.split("\n").filter((line) => /error/i.test(line))).toEqual([]);
	expect(result.exitCode).toBe(0);
	const once = { timeline: 1, scenes: 1 };
	expect(JSON.parse(new TextDecoder().decode(result.stdout))).toEqual({
		apply1: once,
		apply2: once,
		undo: once,
		redo: once,
		failed: once,
	});
});
