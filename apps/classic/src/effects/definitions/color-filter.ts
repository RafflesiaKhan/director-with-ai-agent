import type { EffectDefinition } from "@/effects/types";
import { visualsOf } from "@/openfilm-library/catalogue";

export const COLOR_FILTER = "color-filter";
const filters = visualsOf("filter");

export const findGrade = (id: string) =>
	filters.find((filter) => filter.id === id)?.grade;

/** OpenFilm's colour filters. They are run by `gradeCanvas`, not by a compositor shader. */
export const colorFilterEffectDefinition: EffectDefinition = {
	type: COLOR_FILTER,
	name: "Colour filter",
	keywords: ["colour", "color", "filter", "grade", "look"],
	params: [
		{
			key: "filter",
			label: "Filter",
			type: "select",
			default: "filter/cinematic",
			options: filters.map(({ id, name }) => ({ value: id, label: name })),
		},
		{
			key: "strength",
			label: "Strength",
			type: "number",
			default: 100,
			min: 0,
			max: 100,
			step: 1,
		},
	],
	renderer: { passes: [] },
	grade: ({ filter, strength }) => {
		const share =
			Math.round(Math.min(100, Math.max(0, Number(strength)))) / 100;
		return share > 0
			? { key: `${filter}@${share}`, filter: String(filter), strength: share }
			: null;
	},
};
