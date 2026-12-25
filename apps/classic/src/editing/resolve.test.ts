import { describe, expect, test } from "bun:test";
import type { MusicItem } from "@/music/types";
import type { WordTiming } from "@/production/contract";
import { karaokeCues } from "@/subtitles/karaoke";
import { sentenceCaptions } from "@/subtitles/sentence-captions";
import type { Edit } from "./contract";
import {
	EMPHASIS_STYLE,
	FAST_SHORT_DEFAULTS,
	HOOK_STYLE,
	SAFE_ZONE,
	SLAM_STYLE,
	TEXT_OUTLINE,
} from "./defaults";
import {
	type EditContext,
	type EditScene,
	PUSH_IN_ID,
	popInKeyframes,
	resolveEditPlan,
	slamStyle,
} from "./resolve";

const words = (list: string[], from = 0.5): WordTiming[] =>
	list.map((word, index) => ({
		word,
		start: from + index * 0.5,
		end: from + index * 0.5 + 0.4,
	}));

const scene1Words = words(["Nobody", "told", "me.", "I", "never,", "ever."]);
const scene2Words = words(["It", "was", "all", "there", "again."]);

function context({
	audioStart1 = 0.2,
	base = 1,
	scenes,
}: {
	audioStart1?: number;
	base?: number;
	scenes?: EditScene[];
} = {}): EditContext {
	return {
		scenes: scenes ?? [
			{
				id: "s1",
				name: "Intro",
				clip: { trackId: "t1", elementId: "c1", start: 0, end: 10 },
				audioStart: audioStart1,
				words: scene1Words,
				shots: [],
			},
			{
				id: "s2",
				name: "Middle",
				clip: { trackId: "t1", elementId: "c2", start: 10, end: 20 },
				audioStart: 10,
				words: scene2Words,
				shots: [
					{
						shotId: "a",
						trackId: "t1",
						elementId: "shot-a",
						start: 10,
						end: 14,
					},
					{
						shotId: "b",
						trackId: "t1",
						elementId: "shot-b",
						start: 14,
						end: 20,
					},
				],
			},
		],
		baseScale: () => base,
		soundSeconds: (id) => (id === "whoosh" ? 0.9 : undefined),
	};
}

const musicItem: MusicItem = {
	id: "m1",
	provider: "openverse",
	title: "Calm",
	creator: "Someone",
	url: "https://example.com/m1",
	audioUrl: "https://example.com/m1.mp3",
	license: "CC0",
	licenseUrl: "https://example.com/cc0",
	attribution: "Calm by Someone",
};

const edit = (fields: Partial<Edit> & Pick<Edit, "id" | "kind">): Edit => ({
	enabled: true,
	why: "test",
	...fields,
});
const run = (edits: Edit[], ctx = context()) =>
	resolveEditPlan({
		context: ctx,
		plan: { version: 1, edits },
		defaults: FAST_SHORT_DEFAULTS,
	});

describe("resolveEditPlan", () => {
	test("music spans the placed scenes", () => {
		const ctx = context();
		ctx.scenes[0].clip = undefined;
		const out = run([edit({ id: "m", kind: "music", music: musicItem })], ctx);
		expect(out.music).toEqual([
			{
				editId: "m",
				item: musicItem,
				start: 10,
				duration: 10,
				gainDb: FAST_SHORT_DEFAULTS.musicGainDb,
			},
		]);
		expect(FAST_SHORT_DEFAULTS.musicGainDb).toBe(-20);
		const both = run([edit({ id: "m", kind: "music", music: musicItem })]);
		expect(both.music[0]).toMatchObject({ start: 0, duration: 20 });
	});

	test("music fails with no placed scene", () => {
		const ctx = context();
		for (const scene of ctx.scenes) scene.clip = undefined;
		const out = run([edit({ id: "m", kind: "music", music: musicItem })], ctx);
		expect(out.music).toEqual([]);
		expect(out.statuses).toEqual([
			{ editId: "m", ok: false, reason: "No scene is on the timeline." },
		]);
	});

	test("hook runs from the scene start to its last word", () => {
		const out = run([
			edit({ id: "h", kind: "hook", sceneId: "s1", text: "Wait", lastWord: 2 }),
		]);
		const hook = out.texts[0];
		expect(hook.role).toBe("hook");
		expect(hook.start).toBe(0);
		expect(hook.start + hook.duration).toBeCloseTo(0.2 + scene1Words[2].end);
		expect(hook.popIn).toBe(true);
		expect(hook.style).toBe(HOOK_STYLE);
		expect(out.statuses).toEqual([{ editId: "h", ok: true }]);
	});

	test("hook without a last word lasts hookSeconds", () => {
		const out = run([
			edit({ id: "h", kind: "hook", sceneId: "s2", text: "Wait" }),
		]);
		expect(out.texts[0].start).toBe(10);
		expect(out.texts[0].duration).toBe(1.8);
	});

	test("emphasis lands on its word and strips punctuation", () => {
		const out = run([
			edit({ id: "e", kind: "emphasis", sceneId: "s1", wordIndex: 4 }),
		]);
		const text = out.texts[0];
		expect(text.text).toBe("never");
		expect(text.start).toBeCloseTo(0.2 + scene1Words[4].start);
		expect(text.duration).toBeCloseTo(0.55);
		expect(text.role).toBe("emphasis");
		expect(text.style).toBe(EMPHASIS_STYLE);
	});

	test("emphasis uses its own text when given", () => {
		const out = run([
			edit({
				id: "e",
				kind: "emphasis",
				sceneId: "s1",
				wordIndex: 4,
				text: "NEVER",
			}),
		]);
		expect(out.texts[0].text).toBe("NEVER");
	});

	test("word time includes the voice trim", () => {
		const emphasis = edit({
			id: "e",
			kind: "emphasis",
			sceneId: "s1",
			wordIndex: 3,
		});
		const normal = run([emphasis]).texts[0].start;
		const trimmed = run([emphasis], context({ audioStart1: 0.2 - 0.5 }))
			.texts[0].start;
		expect(trimmed).toBeCloseTo(normal - 0.5);
	});

	test("zoom punch targets the shot under the word and rides the base scale", () => {
		// Scene 2 word 3 starts at 10 + 2.0 = 12.0, inside shot a; word 4 at 12.5 too.
		const out = run(
			[edit({ id: "z", kind: "zoom-punch", sceneId: "s2", wordIndex: 3 })],
			context({ base: 1.2 }),
		);
		expect(out.keyframes).toHaveLength(6);
		expect(out.keyframes.every((key) => key.elementId === "shot-a")).toBe(true);
		const x = out.keyframes.filter(
			(k) => k.propertyPath === "transform.scaleX",
		);
		expect(x.map((k) => k.value)).toEqual([1.2, 1.2 * 1.12, 1.2]);
		expect(x.map((k) => k.localSeconds)).toEqual([
			scene2Words[3].start + 10 - 10,
			scene2Words[3].start + 0.08,
			scene2Words[3].start + 0.35,
		]);
	});

	test("every still shot pushes in slowly; a scene with shots leaves its clip alone", () => {
		const ctx = { ...context({ base: 1.2 }), canPush: () => true };
		const out = run([], ctx);
		const ends = out.keyframes.filter(
			(k) => k.propertyPath === "transform.scaleX",
		);
		expect(out.keyframes.every((k) => k.editId === PUSH_IN_ID)).toBe(true);
		expect(ends.map((k) => [k.elementId, k.localSeconds, k.value])).toEqual([
			["c1", 0, 1.2],
			["c1", 10, 1.2 * 1.06],
			["shot-a", 0, 1.2],
			["shot-a", 4, 1.2 * 1.06],
			["shot-b", 0, 1.2],
			["shot-b", 6, 1.2 * 1.06],
		]);
		expect(run([], context()).keyframes).toHaveLength(0);
		expect(
			run([], { ...context(), canPush: () => false }).keyframes,
		).toHaveLength(0);
	});

	test("a zoom punch on a pushed shot rides the push", () => {
		const ctx = { ...context(), canPush: () => true };
		const out = run(
			[edit({ id: "z", kind: "zoom-punch", sceneId: "s2", wordIndex: 3 })],
			ctx,
		);
		const punch = out.keyframes.filter(
			(k) => k.editId === "z" && k.propertyPath === "transform.scaleX",
		);
		const push = (local: number) => 1 + (0.06 * local) / 4;
		expect(punch[0].value).toBeCloseTo(push(punch[0].localSeconds));
		expect(punch[1].value).toBeCloseTo(push(punch[1].localSeconds) * 1.12);
		expect(punch[2].value).toBeCloseTo(push(punch[2].localSeconds));
	});

	test("shots on either side of a soft transition do not push in", () => {
		const ctx = { ...context(), canPush: () => true };
		const pushedIds = (edits: Edit[]) => [
			...new Set(
				run(edits, ctx)
					.keyframes.filter((k) => k.editId === PUSH_IN_ID)
					.map((k) => k.elementId),
			),
		];
		const into = (transition: "dip" | "hard") =>
			edit({
				id: "t",
				kind: "transition",
				sceneId: "s2",
				cutBefore: "b",
				transition,
			});
		expect(pushedIds([into("dip")])).toEqual(["c1"]);
		expect(pushedIds([into("hard")])).toEqual(["c1", "shot-a", "shot-b"]);
	});

	test("zoom punch uses the scene clip when no shot covers the word", () => {
		const out = run([
			edit({ id: "z", kind: "zoom-punch", sceneId: "s1", wordIndex: 1 }),
		]);
		expect(out.keyframes[0].elementId).toBe("c1");
	});

	test("zoom punch near a clip end is clamped", () => {
		const ctx = context({
			scenes: [
				{
					id: "s1",
					name: "Intro",
					clip: { trackId: "t1", elementId: "c1", start: 0, end: 2 },
					audioStart: 0,
					words: [{ word: "end", start: 1.9, end: 2 }],
					shots: [],
				},
			],
		});
		const out = run(
			[edit({ id: "z", kind: "zoom-punch", sceneId: "s1", wordIndex: 0 })],
			ctx,
		);
		const x = out.keyframes.filter(
			(k) => k.propertyPath === "transform.scaleX",
		);
		expect(x.map((k) => k.localSeconds)).toEqual([1.9, 1.98, 2]);
	});

	test("a hook ending before its scene's picture fails", () => {
		const out = run(
			[edit({ id: "h", kind: "hook", sceneId: "s1", text: "x", lastWord: 0 })],
			context({ audioStart1: -5 }),
		);
		expect(out.texts).toHaveLength(0);
		expect(out.statuses[0]).toEqual({
			editId: "h",
			ok: false,
			reason: "Word 0 is outside “Intro”'s picture.",
		});
	});

	test("a zoom punch on a word past its picture fails", () => {
		// Word 1 starts at 9.5 + 1.0 = 10.5, after the Intro clip ends at 10.
		const out = run(
			[edit({ id: "z", kind: "zoom-punch", sceneId: "s1", wordIndex: 1 })],
			context({ audioStart1: 9.5 }),
		);
		expect(out.keyframes).toHaveLength(0);
		expect(out.statuses[0]).toEqual({
			editId: "z",
			ok: false,
			reason: "Word 1 is outside “Intro”'s picture.",
		});
	});

	test("transition goes before the named shot, or before the scene", () => {
		const out = run([
			edit({
				id: "a",
				kind: "transition",
				sceneId: "s2",
				cutBefore: "b",
				transition: "push-left",
			}),
			edit({ id: "b", kind: "transition", sceneId: "s2", transition: "dip" }),
			edit({ id: "c", kind: "transition", sceneId: "s2", transition: "hard" }),
		]);
		expect(out.transitions).toEqual([
			{
				editId: "a",
				trackId: "t1",
				elementId: "shot-b",
				transition: "push-left",
			},
			{ editId: "b", trackId: "t1", elementId: "c2", transition: "dip" },
		]);
		expect(out.statuses.map((s) => s.ok)).toEqual([true, true, true]);
	});

	test("lead sound ends on its word", () => {
		const out = run([
			edit({
				id: "s",
				kind: "sound",
				sceneId: "s1",
				wordIndex: 3,
				sound: "whoosh",
				lead: true,
			}),
			edit({
				id: "t",
				kind: "sound",
				sceneId: "s2",
				cutBefore: "b",
				sound: "whoosh",
			}),
		]);
		expect(out.sounds[0].start).toBeCloseTo(0.2 + scene1Words[3].start - 0.9);
		expect(out.sounds[0].gainDb).toBe(-18);
		expect(out.sounds[0].soundId).toBe("whoosh");
		expect(out.sounds[1].start).toBe(14);
	});

	test("slam captions: one upper-case cue per word until the next word", () => {
		const out = run([edit({ id: "c", kind: "captions", treatment: "slam" })]);
		const s1 = out.texts.filter((t) => t.start < 10);
		expect(s1).toHaveLength(6);
		expect(s1[0].text).toBe("NOBODY");
		expect(s1[2].text).toBe("ME");
		expect(s1[0].duration).toBeCloseTo(0.5);
		expect(s1[5].duration).toBeCloseTo(0.4 + 0.2);
		expect(s1.every((t) => t.popIn && t.style === SLAM_STYLE)).toBe(true);
		// Outlined words low in the frame, no box (plan 29 · E4).
		expect(s1.every((t) => t.outline === TEXT_OUTLINE)).toBe(true);
		expect(SLAM_STYLE.background?.enabled).toBe(false);
		expect(SLAM_STYLE.placement?.verticalAlign).toBe("bottom");
		expect(out.texts).toHaveLength(11);
	});

	test("a long slam word shrinks to fit the width", () => {
		expect(slamStyle("CURIOUS")).toBe(SLAM_STYLE);
		const long = slamStyle("INTERESTING");
		expect(long.fontSize).toBeCloseTo((8 * 8) / 11);
		expect(long.placement).toBe(SLAM_STYLE.placement);
	});

	test("karaoke captions match the existing karaoke cues", () => {
		const out = run([
			edit({ id: "c", kind: "captions", treatment: "karaoke" }),
		]);
		const expected = sentenceCaptions({
			scenes: [
				{ startSeconds: 0.2, words: scene1Words },
				{ startSeconds: 10, words: scene2Words },
			],
		}).flatMap((caption) => karaokeCues(caption));
		expect(out.texts).toHaveLength(expected.length);
		out.texts.forEach((text, index) => {
			expect(text.start).toBeCloseTo(expected[index].startTime);
			expect(text.duration).toBeCloseTo(expected[index].duration);
			expect(text.text).toBe(expected[index].text);
			expect(text.highlight).toEqual(expected[index].highlight);
			expect(text.role).toBe("caption");
		});
	});

	test("sentence captions match sentenceCaptions", () => {
		const out = run([
			edit({ id: "c", kind: "captions", treatment: "sentence" }),
		]);
		const expected = sentenceCaptions({
			scenes: [
				{ startSeconds: 0.2, words: scene1Words },
				{ startSeconds: 10, words: scene2Words },
			],
		});
		expect(out.texts.map((t) => t.text)).toEqual(expected.map((c) => c.text));
		expect(out.texts.every((t) => t.highlight === undefined)).toBe(true);
	});

	test("failures name their cause", () => {
		const ctx = context();
		ctx.scenes.push(
			{
				id: "s3",
				name: "Silent",
				clip: { trackId: "t1", elementId: "c3", start: 20, end: 30 },
				shots: [],
			},
			{
				id: "s4",
				name: "Gone",
				shots: [],
			},
		);
		const good = edit({
			id: "ok",
			kind: "emphasis",
			sceneId: "s1",
			wordIndex: 0,
		});
		const out = run(
			[
				edit({ id: "f1", kind: "hook", sceneId: "nope", text: "x" }),
				edit({ id: "f2", kind: "hook", sceneId: "s4", text: "x" }),
				edit({ id: "f3", kind: "emphasis", sceneId: "s3", wordIndex: 0 }),
				edit({ id: "f4", kind: "emphasis", sceneId: "s1", wordIndex: 6 }),
				edit({
					id: "f5",
					kind: "transition",
					sceneId: "s2",
					cutBefore: "zzz",
					transition: "dip",
				}),
				edit({
					id: "f6",
					kind: "sound",
					sceneId: "s1",
					wordIndex: 0,
					sound: "boom",
				}),
				good,
			],
			ctx,
		);
		expect(out.statuses.map((s) => s.reason)).toEqual([
			"Scene “nope” is not in this draft.",
			"Scene “Gone” is not on the timeline.",
			"Get word timings first for “Silent”.",
			"Word 6 is past the end of “Intro” (6 words).",
			"Shot “zzz” is not on the timeline.",
			"Unknown sound “boom”.",
			undefined,
		]);
		expect(out.statuses.map((s) => s.ok)).toEqual([
			false,
			false,
			false,
			false,
			false,
			false,
			true,
		]);
		expect(out.texts).toHaveLength(1);
		expect(out.transitions).toHaveLength(0);
		expect(out.sounds).toHaveLength(0);
	});

	test("captions need at least one timed scene", () => {
		const ctx = context();
		for (const scene of ctx.scenes) scene.words = undefined;
		const out = run(
			[edit({ id: "c", kind: "captions", treatment: "sentence" })],
			ctx,
		);
		expect(out.statuses[0]).toEqual({
			editId: "c",
			ok: false,
			reason: "Get word timings first for at least one scene.",
		});
	});

	test("disabled edits are ignored", () => {
		const out = run([
			edit({
				id: "h",
				kind: "hook",
				sceneId: "s1",
				text: "Wait",
				enabled: false,
			}),
		]);
		expect(out.texts).toHaveLength(0);
		expect(out.statuses).toHaveLength(0);
	});
});

describe("popInKeyframes", () => {
	test("scales 0.7 to 1.08 to 1 and fades in", () => {
		const keys = popInKeyframes(0.25);
		const at = (path: string) =>
			keys
				.filter((k) => k.path === path)
				.map((k) => [Number(k.at.toFixed(4)), k.value]);
		const scale = [
			[0, 0.7],
			[0.15, 1.08],
			[0.25, 1],
		];
		expect(keys).toHaveLength(8);
		expect(at("transform.scaleX")).toEqual(scale);
		expect(at("transform.scaleY")).toEqual(scale);
		expect(at("opacity")).toEqual([
			[0, 0],
			[0.1, 1],
		]);
	});
});

describe("text styles", () => {
	test("resolved sentence and karaoke captions respect the safe zone", () => {
		for (const treatment of ["sentence", "karaoke"] as const) {
			const out = run([edit({ id: "c", kind: "captions", treatment })]);
			expect(out.texts.length).toBeGreaterThan(0);
			for (const { style } of out.texts) {
				expect(style.placement?.marginVerticalRatio).toBeGreaterThanOrEqual(
					SAFE_ZONE.bottom,
				);
				expect(style.placement?.marginLeftRatio).toBeGreaterThanOrEqual(
					SAFE_ZONE.side,
				);
				expect(style.placement?.marginRightRatio).toBeGreaterThanOrEqual(
					SAFE_ZONE.side,
				);
			}
		}
	});

	test("stay inside the safe zone", () => {
		for (const style of [HOOK_STYLE, EMPHASIS_STYLE, SLAM_STYLE]) {
			expect(style.placement?.marginLeftRatio).toBeGreaterThanOrEqual(
				SAFE_ZONE.side,
			);
			expect(style.placement?.marginRightRatio).toBeGreaterThanOrEqual(
				SAFE_ZONE.side,
			);
		}
		expect(SLAM_STYLE.placement?.marginVerticalRatio).toBeGreaterThanOrEqual(
			SAFE_ZONE.bottom,
		);
	});
});

describe("cards and callouts", () => {
	test("a card starts with its scene for overlaySeconds, hand-drawn by default", () => {
		const out = run([
			edit({ id: "c", kind: "card", sceneId: "s2", text: "Why?" }),
		]);
		expect(out.overlays).toEqual([
			{
				editId: "c",
				kind: "card",
				block: "hw-title",
				text: "Why?",
				start: 10,
				duration: 2,
			},
		]);
	});

	test("a callout runs from its word to its last word, in the block asked for", () => {
		const out = run([
			edit({
				id: "k",
				kind: "callout",
				sceneId: "s1",
				wordIndex: 1,
				lastWord: 3,
				text: "You",
				block: "lt-soft-pill",
			}),
		]);
		expect(out.overlays[0]).toMatchObject({
			block: "lt-soft-pill",
			start: 0.2 + scene1Words[1].start,
		});
		expect(out.overlays[0].duration).toBeCloseTo(
			scene1Words[3].end - scene1Words[1].start,
		);
	});

	test("an overlay stops at its scene's end and fails when its last word comes first", () => {
		const ctx = context();
		const clip = ctx.scenes[0].clip;
		if (clip) clip.end = 1;
		expect(
			run(
				[
					edit({
						id: "k",
						kind: "callout",
						sceneId: "s1",
						wordIndex: 0,
						text: "You",
					}),
				],
				ctx,
			).overlays[0].duration,
		).toBeCloseTo(1 - 0.7);
		const out = run([
			edit({
				id: "k",
				kind: "callout",
				sceneId: "s1",
				wordIndex: 3,
				lastWord: 1,
				text: "You",
			}),
		]);
		expect(out.overlays).toEqual([]);
		expect(out.statuses[0]).toEqual({
			editId: "k",
			ok: false,
			reason: "Word 1 comes before the callout's start.",
		});
	});
});
