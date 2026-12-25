import { describe, expect, test } from "bun:test";
import { humanPerspectiveGuideline, popyGuideline } from "./seeds";
import {
	emptyGuideline,
	formToGuideline,
	guidelineToForm,
	idForName,
	listToText,
	textToList,
	validateGuideline,
} from "./form";

describe("brand guideline form mapping", () => {
	test("maps lists one item per line", () => {
		expect(textToList(listToText(["one", "two"]))).toEqual(["one", "two"]);
		expect(textToList(" one\n\n two ")).toEqual(["one", "two"]);
	});

	test("keeps repeatable rows and empty optional sections", () => {
		const form = guidelineToForm({
			...humanPerspectiveGuideline,
			audience: undefined,
			narration: { voiceCast: [], pronunciation: [] },
			styles: [
				{
					id: "one",
					name: "One",
					visualPromptFragments: [],
					negativeConstraints: [],
				},
			],
		});
		expect(formToGuideline(form)).toEqual(form);
	});

	test("round trips both bundled seeds without loss", () => {
		expect(formToGuideline(guidelineToForm(humanPerspectiveGuideline))).toEqual(
			humanPerspectiveGuideline,
		);
		expect(formToGuideline(guidelineToForm(popyGuideline))).toEqual(
			popyGuideline,
		);
	});

	test("reports invalid fields with their section instead of throwing", () => {
		const result = validateGuideline(emptyGuideline());
		expect("errors" in result && result.errors).toEqual([
			expect.objectContaining({ path: "identity.channelName", section: 0 }),
		]);
		const noStyles = validateGuideline({
			...emptyGuideline("x", "X"),
			styles: [],
		});
		expect("errors" in noStyles && noStyles.errors[0].section).toBe(11);
		expect("value" in validateGuideline(popyGuideline)).toBe(true);
	});

	test("unsaved ids follow the channel name until edited by hand", () => {
		expect(idForName("new-guideline", "", "Stickman Explainer")).toBe(
			"stickman-explainer",
		);
		expect(
			idForName("stickman-explainer", "Stickman Explainer", "Stickman Pro"),
		).toBe("stickman-pro");
		expect(idForName("my-id", "Stickman Explainer", "Other")).toBe("my-id");
		expect(idForName("stickman", "Stickman", "")).toBe("new-guideline");
	});
});
