// Shared by the HyperFrames tab and its route. The core HyperFrames skill is
// always used; these are the creator's optional additions.
export const OPTIONAL_SKILLS = [
	{ id: "video-storytelling", label: "Storytelling script" },
	{ id: "visual-storyboarding", label: "Visual storyboard" },
	{ id: "narration", label: "Narration writing" },
] as const;
export type OptionalSkill = (typeof OPTIONAL_SKILLS)[number]["id"];
export const OPTIONAL_SKILL_IDS = OPTIONAL_SKILLS.map(({ id }) => id) as [
	OptionalSkill,
	...OptionalSkill[],
];
export const VIDEO_LENGTHS = [5, 10, 15, 20, 30, 45, 60, 90, 120];
// Longest brief the tab accepts: room for a long chapter's narration, beats,
// style block and image list, while still stopping a whole script pasted by mistake.
export const MAX_PROMPT_CHARS = 12_000;
