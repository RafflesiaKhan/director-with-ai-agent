import { expect, mock, test } from "bun:test";
import {
	planVoiceoverFit,
	createVoiceoverFitAdapter,
	type FitClip,
	type VoiceoverFitSource,
} from "./voiceover-fit";
import {
	editorTools,
	editorToolSchemas,
	isEditorReadTool,
} from "./editor-tool-contract";

function fixture(): FitClip[] {
	return [
		{
			id: "visual",
			trackId: "main",
			name: "Scene 1",
			type: "image",
			startTime: 0,
			duration: 4000,
			storySceneId: "story1",
		},
		{
			id: "next",
			trackId: "main",
			name: "Scene 2",
			type: "image",
			startTime: 4000,
			duration: 4000,
			storySceneId: "story2",
		},
		{
			id: "voice2",
			trackId: "audio",
			name: "Voice 2",
			type: "audio",
			startTime: 4000,
			duration: 1500,
			storySceneId: "story2",
		},
		{
			id: "caption",
			trackId: "text",
			name: "Caption",
			type: "text",
			startTime: 5000,
			duration: 1000,
		},
	];
}
test("fitting extends one still and shifts all later clips uniformly, preserving offsets and sources", () => {
	const clips = fixture(),
		before = JSON.stringify(clips);
	const plan = planVoiceoverFit(clips, "visual", 4800);
	expect(plan.duration).toBe(4800);
	expect(plan.delta).toBe(800);
	expect(plan.moves.map((clip) => [clip.id, clip.newStartTime])).toEqual([
		["next", 4800],
		["voice2", 4800],
		["caption", 5800],
	]);
	expect(JSON.stringify(clips)).toBe(before);
	expect(
		planVoiceoverFit(
			[{ ...clips[0], type: "graphic", blank: true }],
			"visual",
			4800,
		).moves,
	).toEqual([]);
});
test("spanning music, overlays and overlapping scenes block a fit; exact boundary ends are safe", () => {
	for (const type of ["audio", "image", "text"])
		expect(() =>
			planVoiceoverFit(
				[
					...fixture(),
					{
						id: "span",
						trackId: "other",
						name: "Manual edit",
						type,
						startTime: 3000,
						duration: 2000,
					},
				],
				"visual",
				4800,
			),
		).toThrow("spans the scene end");
	expect(() =>
		planVoiceoverFit(
			[
				...fixture(),
				{
					id: "before",
					trackId: "audio",
					name: "Before",
					type: "audio",
					startTime: 0,
					duration: 4000,
				},
			],
			"visual",
			4800,
		),
	).not.toThrow();
});
test("animated/video/edited placeholders, invalid timing, existing audio and non-extension requests are refused", () => {
	for (const patch of [
		{ type: "video" },
		{ type: "graphic", blank: false },
		{ animated: true },
	])
		expect(() =>
			planVoiceoverFit([{ ...fixture()[0], ...patch }], "visual", 4800),
		).toThrow();
	for (const duration of [0, -1, NaN, Infinity, 4000, 3000, 4800.5])
		expect(() => planVoiceoverFit(fixture(), "visual", duration)).toThrow();
	expect(() =>
		planVoiceoverFit([...fixture(), fixture()[0]], "visual", 4800),
	).toThrow("duplicate");
	expect(() =>
		planVoiceoverFit(
			[
				...fixture(),
				{ ...fixture()[2], id: "existing-voice", storySceneId: "story1" },
			],
			"visual",
			4800,
		),
	).toThrow("linked audio");
});
function adapterFixture() {
	let target = { projectId: "p", sceneId: "s", revision: "1" };
	let source: VoiceoverFitSource = {
		visualId: "visual",
		clips: fixture(),
		audioDuration: 4800,
		audioSeconds: 4.8,
		ticksPerSecond: 1000,
		jobIdentity: "saved-job",
		placement: {
			version: 1,
			sceneId: "story1",
			mediaId: "audio1",
			narrationText: "Hello",
			provider: "voice-studio",
			performance: null,
			engine: "omnivoice",
			voice: "default",
		},
	};
	const apply = mock(() => ({ placed: true }));
	const read = mock(async () => structuredClone(source));
	const adapter = createVoiceoverFitAdapter({
		target: () => target,
		source: read,
		apply,
	});
	return {
		adapter,
		apply,
		read,
		setTarget: (next: typeof target) => {
			target = next;
		},
		setSource: (next: VoiceoverFitSource) => {
			source = next;
		},
		source: () => source,
	};
}
test("review never edits, explicit matching approval applies once, and later calls require a fresh review", async () => {
	const f = adapterFixture(),
		review = await f.adapter.review({ version: 1, sceneId: "story1" });
	expect(f.apply).not.toHaveBeenCalled();
	expect(review.afterSeconds).toBe(4.8);
	expect(review.shifts).toHaveLength(3);
	expect(await f.adapter.apply(review.id)).toEqual({ placed: true });
	expect(f.apply).toHaveBeenCalledTimes(1);
	await expect(f.adapter.apply(review.id)).rejects.toThrow("expired");
});
test("stale project, timeline, audio or job identity cannot apply an old review", async () => {
	for (const kind of ["project", "timeline", "audio", "job"]) {
		const f = adapterFixture(),
			review = await f.adapter.review({ version: 1, sceneId: "story1" });
		if (kind === "project")
			f.setTarget({ ...review.target, projectId: "other" });
		if (kind === "timeline") f.setTarget({ ...review.target, revision: "2" });
		if (kind === "audio") f.setSource({ ...f.source(), audioDuration: 5000 });
		if (kind === "job")
			f.setSource({ ...f.source(), jobIdentity: "other-job" });
		await expect(f.adapter.apply(review.id)).rejects.toThrow();
		expect(f.apply).not.toHaveBeenCalled();
	}
});
test("Stop or a timeline change during asynchronous revalidation blocks edits", async () => {
	for (const action of ["stop", "change"]) {
		const f = adapterFixture(),
			controller = new AbortController(),
			review = await f.adapter.review({ version: 1, sceneId: "story1" });
		f.read.mockImplementation(async () => {
			if (action === "stop") controller.abort();
			else f.setTarget({ ...review.target, revision: "2" });
			return structuredClone(f.source());
		});
		await expect(
			f.adapter.apply(review.id, controller.signal),
		).rejects.toThrow();
		expect(f.apply).not.toHaveBeenCalled();
	}
});
test("the agent can inspect a fit but receives no application tool or approval authority", () => {
	expect(isEditorReadTool("review_scene_voiceover_fit")).toBe(true);
	expect(
		editorTools.some((tool) => tool.name === "review_scene_voiceover_fit"),
	).toBe(true);
	expect(
		editorTools.some(
			(tool) => String(tool.name) === "apply_scene_voiceover_fit",
		),
	).toBe(false);
	expect(
		editorToolSchemas.apply_scene_voiceover_fit.safeParse({
			reviewId: "invented",
		}).success,
	).toBe(false);
});
