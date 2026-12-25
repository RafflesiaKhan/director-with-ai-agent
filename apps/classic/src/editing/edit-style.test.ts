import { describe, expect, test } from "bun:test";
import type { Production, ProductionDraft } from "@/production/contract";
import { styleWarnings } from "./checks";
import type { Edit, EditPlan, EditStyle } from "./contract";
import { editPlanSchema, editStyleSchema } from "./contract";
import {
	availableEditStyles,
	EDIT_STYLE_PRESETS,
	editDefaults,
	resolveEditStyle,
} from "./edit-style";
import { mergeEditPlan } from "./plan-merge";

const calm = EDIT_STYLE_PRESETS["calm-short"].values;
const fast = EDIT_STYLE_PRESETS["fast-short"].values;
const withChannel = (
	styles: { id: string; isDefault: boolean; editing: EditStyle }[],
) =>
	({
		series: {
			guidelineSnapshot: {
				editStyles: styles.map((style) => ({ ...style, name: style.id })),
			},
		},
	}) as unknown as Production;
const withPlan = (plan?: Partial<EditPlan>) =>
	({ editPlan: plan && { version: 1, edits: [], ...plan } }) as ProductionDraft;

describe("edit style presets", () => {
	test("every starter is a valid edit style", () => {
		for (const preset of Object.values(EDIT_STYLE_PRESETS))
			expect(editStyleSchema.safeParse(preset.values).success).toBe(true);
	});

	test("Fast short keeps E1's numbers; Calm short is slower and quieter", () => {
		expect(editDefaults(fast).stillLimitSeconds).toBe(1.5);
		expect(editDefaults(fast).soundsPerSecond).toBeCloseTo(1 / 1.5);
		expect(editDefaults(calm).stillLimitSeconds).toBe(6);
		expect(editDefaults(calm).soundsPerSecond).toBe(0);
		expect(calm.kinds).not.toContain("emphasis");
		expect(calm.kinds).not.toContain("sound");
	});
});

describe("resolveEditStyle", () => {
	test("the style recorded on the plan wins", () => {
		const recorded = { id: "calm-short", name: "Calm short", values: calm };
		const { style, chosen } = resolveEditStyle(
			withChannel([{ id: "x", isDefault: true, editing: fast }]),
			withPlan({ style: recorded }),
		);
		expect(style).toEqual(recorded);
		expect(chosen).toBe(true);
	});

	test("then the channel's default style, never another channel style", () => {
		expect(
			resolveEditStyle(
				withChannel([
					{ id: "other", isDefault: false, editing: fast },
					{ id: "main", isDefault: true, editing: calm },
				]),
				withPlan(),
			).style.id,
		).toBe("channel:main");
		const { style, chosen } = resolveEditStyle(
			withChannel([{ id: "other", isDefault: false, editing: calm }]),
			withPlan(),
		);
		expect(style.id).toBe("fast-short");
		expect(chosen).toBe(false);
	});

	test("with nothing chosen it falls back to Fast short, marked not chosen", () => {
		expect(resolveEditStyle(undefined, undefined)).toEqual({
			style: { id: "fast-short", name: "Fast short", values: fast },
			chosen: false,
		});
	});

	test("lists the channel's styles before the starters", () => {
		expect(
			availableEditStyles(
				withChannel([{ id: "main", isDefault: true, editing: calm }]),
			).map((style) => style.id),
		).toEqual(["channel:main", "fast-short", "story-short", "calm-short"]);
	});
});

describe("styleWarnings", () => {
	const style = { id: "calm-short", name: "Calm short", values: calm };
	const edit = (fields: Partial<Edit>) =>
		({ id: "e", kind: "emphasis", enabled: true, why: "", ...fields }) as Edit;

	test("names kinds, caption treatment and transitions the style does not use", () => {
		expect(
			styleWarnings(
				style,
				[
					edit({ id: "a", kind: "emphasis" }),
					edit({ id: "b", kind: "sound" }),
					edit({ id: "c", kind: "captions", treatment: "slam" }),
					edit({ id: "d", kind: "transition", transition: "push-left" }),
					edit({ id: "f", kind: "transition", transition: "dip" }),
					edit({ id: "g", kind: "transition", transition: "hard" }),
				],
				30,
			),
		).toEqual([
			"Calm short does not use emphasis, sound edits.",
			"Calm short captions are sentence, not slam.",
			"1 emphasis and zoom punches in 30.0 s; Calm short allows about 0 (0 per 10 s).",
			"Transition “d” is push-left; Calm short uses dip.",
		]);
	});

	test("a plan without captions is warned when the style has them", () => {
		expect(styleWarnings(style, [], 10)).toEqual([
			"Calm short has sentence captions; the plan has none.",
		]);
	});

	test("a plan that follows the style has no warnings", () => {
		const fastStyle = { id: "fast-short", name: "Fast short", values: fast };
		expect(
			styleWarnings(
				fastStyle,
				[
					edit({ id: "c", kind: "captions", treatment: "slam" }),
					edit({ id: "a" }),
					edit({ id: "b", kind: "zoom-punch" }),
					edit({ id: "t", kind: "transition", transition: "push-left" }),
				],
				10,
			),
		).toEqual([]);
	});
});

describe("the plan's style", () => {
	const recorded = { id: "calm-short", name: "Calm short", values: calm };
	const current: EditPlan = { version: 2, style: recorded, edits: [] };
	const input = { note: null, replaceScenes: null, edits: [] };

	test("is kept by a save without a style and replaced by one with a style", () => {
		expect(mergeEditPlan(current, input).style).toEqual(recorded);
		const fastStyle = { id: "fast-short", name: "Fast short", values: fast };
		expect(
			mergeEditPlan(current, { ...input, style: fastStyle }).style,
		).toEqual(fastStyle);
	});

	test("is validated with the plan", () => {
		expect(editPlanSchema.safeParse(current).success).toBe(true);
		expect(
			editPlanSchema.safeParse({
				...current,
				style: { ...recorded, values: { ...calm, stillLimitSeconds: 0 } },
			}).success,
		).toBe(false);
	});
});
