import { guidelineSchema, type Guideline } from "./schema";

export const guidelineFormSections = [
	{ key: "identity", label: "Identity" },
	{ key: "audience", label: "Audience" },
	{ key: "editorial", label: "Editorial" },
	{ key: "storyAndHooks", label: "Story and hooks" },
	{ key: "narration", label: "Narration and voice cast" },
	{ key: "visualIdentity", label: "Visual identity" },
	{ key: "captions", label: "Captions" },
	{ key: "sound", label: "Sound" },
	{ key: "titlesAndThumbnails", label: "Titles and thumbnails" },
	{ key: "productionDefaults", label: "Production defaults" },
	{ key: "examples", label: "Examples" },
	{ key: "styles", label: "Styles" },
] as const;

export function listToText(value: string[] | undefined) {
	return value?.join("\n") ?? "";
}

export function textToList(value: string) {
	return value
		.split("\n")
		.map((item) => item.trim())
		.filter(Boolean);
}

export function guidelineToForm(guideline: Guideline): Guideline {
	return structuredClone(guideline);
}

export function formToGuideline(form: Guideline): Guideline {
	return guidelineSchema.parse(structuredClone(form));
}

export type GuidelineFormError = {
	path: string;
	section: number;
	message: string;
};

export function validateGuideline(
	form: Guideline,
): { value: Guideline } | { errors: GuidelineFormError[] } {
	const result = guidelineSchema.safeParse(structuredClone(form));
	if (result.success) return { value: result.data };
	return {
		errors: result.error.issues.map((issue) => ({
			path: issue.path.join("."),
			section: Math.max(
				0,
				guidelineFormSections.findIndex(
					(section) => section.key === issue.path[0],
				),
			),
			message: issue.message,
		})),
	};
}

/** Until the creator edits the id by hand, an unsaved guideline's id follows its name. */
export function idForName(
	currentId: string,
	previousName: string,
	nextName: string,
) {
	return currentId === "new-guideline" ||
		currentId === slugifyChannelName(previousName)
		? slugifyChannelName(nextName) || "new-guideline"
		: currentId;
}

export function slugifyChannelName(name: string) {
	return name
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "")
		.slice(0, 80);
}

export function emptyGuideline(
	id = "new-guideline",
	channelName = "",
): Guideline {
	return {
		version: 1,
		id,
		status: "draft",
		revision: 0,
		identity: { channelName, languages: [], platforms: [] },
		styles: [
			{
				id: "style-1",
				name: "Primary style",
				visualPromptFragments: [],
				negativeConstraints: [],
			},
		],
	};
}
