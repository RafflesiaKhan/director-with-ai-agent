/**
 * OpenArt image models the Director may suggest and the creator may pick for a run
 * (plan 28). "Good for" follows OpenArt's own descriptions; credits are always
 * quoted live, so none are stored here.
 */
export const IMAGE_MODELS = [
	{
		id: "gpt-image-2-5-flare",
		name: "GPT Image 2.5 Flare",
		goodFor: "Fast generation with text and layout control; variations",
	},
	{
		id: "gpt-image-2-5-sunburst",
		name: "GPT Image 2.5 Sunburst",
		goodFor: "Detailed images, accurate lettering, controlled edits",
	},
	{
		id: "kling-3-omni",
		name: "Kling 3 Omni",
		goodFor: "Detailed images with element references",
	},
	{
		id: "byte-plus-seedream-5-5",
		name: "Seedream 5.5",
		goodFor: "Reference-guided edits, consistent visuals",
	},
	{
		id: "nano-banana-2-lite",
		name: "Nano Banana 2 Lite",
		goodFor: "Fast, economical drafts and many variations",
	},
	{
		id: "byte-plus-seedream-5-lite",
		name: "Seedream 5 Lite",
		goodFor: "Stylised illustration, anime, posters at lower cost",
	},
	{
		id: "minimax-h3-image",
		name: "MiniMax H3 Image",
		goodFor: "Directed camera angles, lighting, storyboard frames",
	},
	{
		id: "nano-banana-2",
		name: "Nano Banana 2",
		goodFor: "Realistic people, reference-guided images",
	},
	{
		id: "nano-banana-2-1",
		name: "Nano Banana 2.1",
		goodFor: "Realistic, consistent faces and multiple subjects",
	},
	{
		id: "byte-plus-seedream-5-pro",
		name: "Seedream 5 Pro",
		goodFor: "Detailed 2D illustration, anime, combined references",
	},
	{
		id: "gpt-image-2-6-flare",
		name: "GPT Image 2.6 Flare",
		goodFor: "Precise edits, infographics, transparent backgrounds",
	},
	{
		id: "flux-3-image",
		name: "FLUX 3 Image",
		goodFor: "Several references with preserved faces and details",
	},
	{
		id: "nano-banana-pro",
		name: "Nano Banana Pro",
		goodFor: "Long in-image text, consistent subjects, repeated edits",
	},
	{
		id: "ideogram-4-5",
		name: "Ideogram 4.5",
		goodFor: "Lettering, posters, signage",
	},
] as const;
export type ImageModelId = (typeof IMAGE_MODELS)[number]["id"];
export const DEFAULT_IMAGE_MODEL: ImageModelId = "gpt-image-2-5-flare";
export const imageModelIds = IMAGE_MODELS.map((model) => model.id) as [
	ImageModelId,
	...ImageModelId[],
];
