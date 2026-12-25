import { expect, test } from "bun:test";

// Runs in its own process with apply.test.ts's stubs: the real tool handlers and apply path.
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
	processMediaAssets: async ({ files }) => files.map((file) => ({ type: "audio", name: file.name, duration: file.name.startsWith("m1") ? 5 : 0.3 })),
}));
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

const { saveDraftVersion } = await import("./src/production/project-draft");
const { EDIT_STYLE_PRESETS } = await import("./src/editing/edit-style");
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
const clip = (id, type, start, seconds) => ({
	id, type, name: id, startTime: start * T, duration: seconds * T, trimStart: 0, trimEnd: 0,
	opacity: 1, mediaId: "m", sourceType: "upload", volume: 0,
	transform: { scaleX: 1, scaleY: 1, position: { x: 0, y: 0 }, rotate: 0 },
});
project = { metadata: { id: "p" }, settings: { canvasSize: { width: 1080, height: 1920 } }, production, scenes: [] };
editor.scenes.setScenes({
	activeSceneId: "scene",
	scenes: [{ id: "scene", name: "Main", bookmarks: [], tracks: {
		overlay: [],
		main: { id: "main", type: "video", name: "main", elements: [clip("scene-clip", "image", 0, 20)] },
		audio: [{ id: "voice-track", type: "audio", name: "a", elements: [clip("voice-clip", "audio", 0, 18)] }],
	} }],
});
const { getEditorTools } = await import("./src/director/editor-tools");
const tools = getEditorTools(editor);
const invoke = (name, args) => tools.dispatch({ id: crypto.randomUUID(), name, args, target: tools.target() });
const draft = () => project.production.drafts[0];

// Nothing picked and no channel style: Fast short as a fallback, not chosen, so the agent asks.
let read = await invoke("read_edit_style", {});
assert.equal(read.error, undefined, read.error);
assert.equal(read.value.style.id, "fast-short");
assert.equal(read.value.chosen, false);
assert.match(read.value.note, /ask which style/);
assert.deepEqual(read.value.available.map((s) => s.id), ["fast-short", "story-short", "calm-short"]);

// The channel's default style (with an Editing section) is used and listed with the others.
const calm = { ...EDIT_STYLE_PRESETS["calm-short"].values, preset: "custom", stillLimitSeconds: 8 };
project = { ...project, production: { ...project.production, series: { id: "c", revision: 1, references: [], usedFables: [], guidelineSnapshot: {
	id: "c", revision: 1, channelName: "C", brief: "", imageGuidance: "",
	editStyles: [
		{ id: "other", name: "Other", isDefault: false, editing: EDIT_STYLE_PRESETS["fast-short"].values },
		{ id: "calm", name: "Calm channel", isDefault: true, editing: calm },
	],
} } } };
read = await invoke("read_edit_style", {});
assert.equal(read.value.style.id, "channel:calm");
assert.equal(read.value.chosen, true);
assert.equal(read.value.note, undefined);
assert.equal(read.value.defaults.stillLimitSeconds, 8);
assert.deepEqual(read.value.available.map((s) => s.id), ["channel:other", "channel:calm", "fast-short", "story-short", "calm-short"]);

// save_edit_plan reports against the plan's style: Calm uses no emphasis, so it warns.
const edit = (id, kind, fields) => ({ id, kind, sceneId, wordIndex: null, lastWord: null, cutBefore: null, text: null, treatment: null, transition: null, sound: null, musicId: null, lead: null, block: null, why: "w", ...fields });
const save = (styleId, edits) => invoke("save_edit_plan", { version: 1, note: null, replaceScenes: null, styleId, edits });
let saved = await save(null, [edit("e1", "emphasis", { wordIndex: 5 })]);
assert.equal(saved.error, undefined, saved.error);
assert.equal(saved.value.saved, true);
assert.equal(saved.value.style, "Calm channel");
assert.equal(draft().editPlan.style, undefined);
assert.ok(saved.value.report.warnings.some((w) => w === "Calm channel does not use emphasis edits."), JSON.stringify(saved.value.report));

// Naming a style records it; the same edit then passes without the warning.
saved = await save("story-short", [edit("e1", "emphasis", { wordIndex: 5 })]);
assert.equal(saved.value.style, "Story short");
assert.equal(draft().editPlan.style.id, "story-short");
assert.ok(!saved.value.report.warnings.some((w) => w.includes("does not use")), JSON.stringify(saved.value.report));
read = await invoke("read_edit_style", {});
assert.equal(read.value.style.id, "story-short");

// A null styleId keeps it; an unknown one is refused and changes nothing.
saved = await save(null, [edit("e2", "hook", { text: "Look" })]);
assert.equal(draft().editPlan.style.id, "story-short");
const before = JSON.stringify(project.production);
saved = await save("nope", []);
assert.equal(saved.value.saved, false);
assert.match(saved.value.error, /not one of read_edit_style/);
assert.equal(JSON.stringify(project.production), before);
console.log("edit-style tools ok");
`;

test("read_edit_style and save_edit_plan resolve, record, report against and refuse edit styles", () => {
	const result = Bun.spawnSync([process.execPath, "-e", script], {
		cwd: process.cwd(),
	});
	expect(new TextDecoder().decode(result.stderr)).toBe("");
	expect(new TextDecoder().decode(result.stdout)).toContain(
		"edit-style tools ok",
	);
	expect(result.exitCode).toBe(0);
});
