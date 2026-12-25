import { afterEach, expect, mock, test } from "bun:test";
import {
	guidelineSnapshot,
	listGuidelines,
	newerRevision,
	readGuideline,
	readLatestReady,
} from "./client";
import type { Guideline } from "./schema";
import { humanPerspectiveGuideline } from "./seeds";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});
function serve(records: Record<string, object>) {
	const calls: string[] = [];
	globalThis.fetch = mock(async (input: RequestInfo | URL) => {
		const url = new URL(String(input), "http://127.0.0.1:3101");
		calls.push(url.pathname + url.search);
		const id = url.searchParams.get("id");
		if (!id)
			return Response.json({
				ids: Object.keys(records).filter((key) => !key.includes("@")),
			});
		const key = url.searchParams.get("revision")
			? `${id}@${url.searchParams.get("revision")}`
			: id;
		return records[key]
			? Response.json(records[key])
			: Response.json({ error: "Guideline not found." }, { status: 404 });
	}) as unknown as typeof fetch;
	return calls;
}

test("reads a pinned revision and names the available guidelines when one is missing", async () => {
	const calls = serve({
		"human-perspective": humanPerspectiveGuideline,
		"human-perspective@1": humanPerspectiveGuideline,
	});
	expect((await readGuideline("human-perspective", 1)).id).toBe(
		"human-perspective",
	);
	expect(calls[0]).toBe(
		"/api/brand-guidelines?id=human-perspective&revision=1",
	);
	await expect(readGuideline("alexander")).rejects.toThrow(
		'Guideline "alexander" was not found. Available: human-perspective (HumanPerspective).',
	);
	expect(await listGuidelines()).toEqual([
		{
			id: "human-perspective",
			name: "HumanPerspective",
			status: "ready",
			revision: 1,
		},
	]);
});

test("the snapshot brief carries beats, hook rules, editorial rules and the episode process", () => {
	const brief = guidelineSnapshot({
		...humanPerspectiveGuideline,
		storyAndHooks: {
			...humanPerspectiveGuideline.storyAndHooks,
			beats: ["hook", "rise", "legacy"],
			goodHooks: [],
			badHooks: [],
			developmentProcess: "Propose an outline first and wait for feedback.",
		},
	}).brief;
	expect(brief).toContain("Story beats: hook → rise → legacy");
	expect(brief).toContain("Hook: A gentle but specific question");
	expect(brief).toContain("Editorial rules: One central question per video");
	expect(brief).toContain(
		"Episode development process (follow it before drafting): Propose an outline first and wait for feedback.",
	);
});

test("a voice model writing guide adds the voice model line to the brief", () => {
	const brief = guidelineSnapshot({
		...humanPerspectiveGuideline,
		narration: {
			...humanPerspectiveGuideline.narration,
			voiceCast: [
				{ name: "Narrator", provider: "elevenlabs", model: "eleven_v4_turbo" },
			],
			pronunciation: [],
			scriptGuide: "Use [short pause] tags in the performance script only.",
		},
	}).brief;
	expect(brief).toContain("Voice model: elevenlabs eleven_v4_turbo.");
	expect(brief).toContain("keep the narration text itself free of audio tags");
	expect(
		guidelineSnapshot({
			...humanPerspectiveGuideline,
			narration: {
				...humanPerspectiveGuideline.narration,
				voiceCast: [
					{
						name: "Narrator",
						provider: "elevenlabs",
						model: "eleven_v4_turbo",
						voiceId: "abc123",
					},
				],
				pronunciation: [],
			},
		}).voice,
	).toEqual({
		provider: "elevenlabs",
		model: "eleven_v4_turbo",
		voiceId: "abc123",
	});
});

test("selection pins the newest ready revision, not later draft edits", async () => {
	const ready = { ...humanPerspectiveGuideline, revision: 2 };
	const calls = serve({
		"human-perspective": {
			...ready,
			status: "draft",
			identity: { ...ready.identity, channelName: "Unreleased edit" },
		},
		"human-perspective@2": ready,
	});
	const pinned = await readLatestReady("human-perspective");
	expect(pinned.revision).toBe(2);
	expect(pinned.status).toBe("ready");
	expect(pinned.identity.channelName).toBe("HumanPerspective");
	expect(calls.at(-1)).toBe(
		"/api/brand-guidelines?id=human-perspective&revision=2",
	);
});

test("a ready working copy or a never-ready draft is pinned as it is", async () => {
	const draft = { ...humanPerspectiveGuideline, status: "draft", revision: 0 };
	const calls = serve({
		"human-perspective": humanPerspectiveGuideline,
		"new-channel": { ...draft, id: "new-channel" },
	});
	expect((await readLatestReady("human-perspective")).revision).toBe(1);
	expect((await readLatestReady("new-channel")).status).toBe("draft");
	expect(calls).toHaveLength(2);
});

test("reports a newer ready revision than the project pinned", async () => {
	serve({
		"human-perspective": {
			...humanPerspectiveGuideline,
			status: "draft",
			revision: 5,
		},
	});
	expect(await newerRevision("human-perspective", 3)).toBe(5);
	expect(await newerRevision("human-perspective", 5)).toBeNull();
	expect(await newerRevision("missing", 1)).toBeNull();
});

test("the project's guideline snapshot carries the default style's pacing", async () => {
	const { PACING_PRESETS } = await import("./schema");
	const paced = {
		...humanPerspectiveGuideline,
		styles: humanPerspectiveGuideline.styles.map((style) => ({
			...style,
			pacing: PACING_PRESETS["calm-storybook"].pacing,
		})),
	};
	expect(guidelineSnapshot(paced).pacing?.preset).toBe("calm-storybook");
	expect(guidelineSnapshot(humanPerspectiveGuideline).pacing).toBeUndefined();
});

test("the snapshot carries styles with an Editing section, the default style marked", () => {
	const editing = {
		preset: "calm-short" as const,
		captions: "sentence" as const,
		emphasisPer10s: 0,
		kinds: ["captions" as const],
		sceneTransition: "dip" as const,
		soundsPer10s: 0,
		soundGainDb: -18,
		musicGainDb: -20,
		stillLimitSeconds: 6,
	};
	const [first, ...rest] = humanPerspectiveGuideline.styles;
	const guideline = {
		...humanPerspectiveGuideline,
		productionDefaults: {
			...humanPerspectiveGuideline.productionDefaults,
			defaultStyleId: "edited",
		},
		styles: [
			{ ...first, id: "plain", name: "Plain", editing: undefined },
			{ ...first, id: "edited", name: "Edited", editing },
			...rest.map((style) => ({ ...style, editing: undefined })),
		],
	} as Guideline;
	expect(guidelineSnapshot(guideline).editStyles).toEqual([
		{ id: "edited", name: "Edited", isDefault: true, editing },
	]);
	expect(
		guidelineSnapshot({
			...guideline,
			styles: guideline.styles.map((style) => ({
				...style,
				editing: undefined,
			})),
		}).editStyles,
	).toBeUndefined();
});
