import { z } from "zod";
import { editStyleSchema } from "@/editing/contract";

const notes = z.string().trim().max(12000).optional();
const text = z.string().trim().max(4000).optional();
const list = z.array(z.string().trim().min(1).max(1000)).max(100).default([]);

export const shotMotions = ["none", "slow-zoom", "pan", "loop"] as const;
export const cutTypes = ["hard", "soft", "dip"] as const;
export const captionTreatments = ["none", "sentence", "karaoke"] as const;
export const pacingPresetIds = [
	"fast-cut",
	"captioned-explainer",
	"calm-storybook",
	"custom",
] as const;
const percent = z.number().int().min(0).max(100);

/** How fast a style cuts and what moves on screen (plan 28). */
export const pacingSchema = z
	.object({
		preset: z.enum(pacingPresetIds),
		shotSeconds: z
			.object({
				min: z.number().min(0.5).max(120),
				max: z.number().min(0.5).max(120),
			})
			.strict()
			.refine((value) => value.min <= value.max, {
				message: "Shortest shot must not be longer than the longest.",
			}),
		shotMix: z
			.object({
				newImages: percent,
				variants: percent,
				crops: percent,
				cards: percent,
			})
			.strict()
			.refine(
				(mix) => mix.newImages + mix.variants + mix.crops + mix.cards === 100,
				{ message: "The shot mix must add up to 100%." },
			),
		shotMotion: z.enum(shotMotions),
		cut: z.enum(cutTypes),
		captions: z.enum(captionTreatments),
	})
	.strict();
export type Pacing = z.infer<typeof pacingSchema>;

export const PACING_PRESETS: Record<
	Exclude<Pacing["preset"], "custom">,
	{ name: string; pacing: Pacing }
> = {
	"fast-cut": {
		name: "Fast-cut stickman",
		pacing: {
			preset: "fast-cut",
			shotSeconds: { min: 2, max: 3 },
			shotMix: { newImages: 40, variants: 30, crops: 0, cards: 30 },
			shotMotion: "none",
			cut: "hard",
			captions: "none",
		},
	},
	"captioned-explainer": {
		name: "Captioned explainer",
		pacing: {
			preset: "captioned-explainer",
			shotSeconds: { min: 3, max: 5 },
			shotMix: { newImages: 60, variants: 20, crops: 20, cards: 0 },
			shotMotion: "slow-zoom",
			cut: "hard",
			captions: "karaoke",
		},
	},
	"calm-storybook": {
		name: "Calm storybook",
		pacing: {
			preset: "calm-storybook",
			shotSeconds: { min: 25, max: 35 },
			shotMix: { newImages: 100, variants: 0, crops: 0, cards: 0 },
			shotMotion: "slow-zoom",
			cut: "soft",
			captions: "sentence",
		},
	},
};

const motionWords: Record<Pacing["shotMotion"], string> = {
	none: "none (still images)",
	"slow-zoom": "slow zoom",
	pan: "slow pan",
	loop: "gentle animated loop",
};

/** One sentence the Director reads; empty when the style has no pacing. */
export function pacingBrief(pacing: Pacing | undefined) {
	if (!pacing) return "";
	const name =
		pacing.preset === "custom" ? "Custom" : PACING_PRESETS[pacing.preset].name;
	const { min, max } = pacing.shotSeconds;
	const mix = pacing.shotMix;
	return `Pacing (${name}): a new visual every ${min === max ? min : `${min}–${max}`} s (${mix.newImages}% new images, ${mix.variants}% variants, ${mix.crops}% crops, ${mix.cards}% cards); motion inside a shot: ${motionWords[pacing.shotMotion]}; cuts: ${pacing.cut}; captions: ${pacing.captions}.`;
}

/** Where a style's values came from when it was learned from a video (plan 29 · E7). */
export const learnedFromSchema = z
	.object({
		source: z.string().min(1).max(2000),
		title: z.string().max(300).optional(),
		at: z.string().max(40),
		marks: z.record(
			z.string().max(60),
			z.enum(["measured", "judged", "guessed"]),
		),
		numbers: z.record(z.string().max(40), z.number()),
		judgedBy: z.string().max(100).optional(),
	})
	.strict();
export type LearnedFrom = z.infer<typeof learnedFromSchema>;

/** Which library style a guideline style was copied from (plan 33). A copy: upstream changes never apply. */
export const libraryRefSchema = z
	.object({
		source: z.string().min(1).max(60),
		slug: z.string().min(1).max(100),
		version: z.string().min(1).max(64),
		licence: z.string().min(1).max(60),
	})
	.strict();
export type LibraryRef = z.infer<typeof libraryRefSchema>;

export const styleSchema = z
	.object({
		id: z.string().trim().min(1).max(100),

		name: z.string().trim().min(1).max(200),

		storyRules: text,

		visualPromptFragments: list,

		negativeConstraints: list,

		pacing: pacingSchema.optional(),

		/** How this style's videos are edited (plan 29 · E3). */
		editing: editStyleSchema.optional(),

		learnedFrom: learnedFromSchema.optional(),

		libraryRef: libraryRefSchema.optional(),

		notes,
	})
	.strict();

export const referenceRoles = [
	"character-sheet",
	"style-sample",
	"palette",
	"background",
	"other",
] as const;

export const guidelineReferenceSchema = z
	.object({
		id: z.string().trim().min(1).max(300),
		url: z
			.string()
			.url()
			.refine(
				(value) => new URL(value).protocol === "https:",
				"Use an HTTPS OpenArt reference",
			),
		label: z.string().trim().min(1).max(200),
		role: z.enum(referenceRoles).default("style-sample"),
		character: text,
		note: text,
	})
	.strict();

export const guidelineSchema = z
	.object({
		version: z.literal(1),
		id: z
			.string()
			.trim()
			.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
		status: z.enum(["draft", "ready"]),
		revision: z.number().int().nonnegative(),
		identity: z
			.object({
				channelName: z.string().trim().min(1).max(200),
				niche: text,
				viewerPromise: text,
				emotionalPosition: text,
				languages: list,
				platforms: list,
				notes,
			})
			.strict(),
		audience: z
			.object({
				whoTheyAre: text,
				whatTheyKnow: text,
				whatTheyCareAbout: text,
				avoid: text,
				notes,
			})
			.strict()
			.optional(),
		editorial: z
			.object({
				principles: list,
				claimAndEvidence: text,
				sensitiveTopics: text,
				notes,
			})
			.strict()
			.optional(),
		storyAndHooks: z
			.object({
				beats: list,
				hookType: text,
				hookLength: text,
				goodHooks: list,
				badHooks: list,
				mainBodyPattern: text,
				endingPattern: text,
				callToAction: text,
				readingLevel: text,
				sentenceLength: text,
				// How the Director develops an episode with the creator (for example outline first, then wait for feedback).
				developmentProcess: text,
				notes,
			})
			.strict()
			.optional(),
		narration: z
			.object({
				narratorPersona: text,
				voiceCast: z
					.array(
						z.object({
							name: z.string().trim().min(1).max(150),
							provider: text,
							model: text,
							voiceId: text,
							languageAccent: text,
							speed: z.number().positive().max(5).optional(),
							deliveryNotes: text,
						}),
					)
					.max(20)
					.default([]),
				wordsPerSecond: z.number().positive().max(20).optional(),
				pronunciation: z
					.array(
						z.object({
							word: z.string().min(1),
							pronunciation: z.string().min(1),
						}),
					)
					.max(100)
					.default([]),
				preferredApproach: text,
				fallbackRules: text,
				// How to write for the chosen voice model (audio tags, punctuation, restrictions).
				scriptGuide: notes,
				notes,
			})
			.strict()
			.optional(),
		visualIdentity: z
			.object({
				recurringCharacters: z
					.array(
						z.object({
							name: z.string().min(1),
							canon: text,
							characterLock: text,
							expressions: list,
						}),
					)
					.max(50)
					.default([]),
				referenceImages: z.array(guidelineReferenceSchema).max(20).default([]),
				palette: list,
				illustrationStyle: text,
				promptFragments: list,
				negativeConstraints: list,
				composition: text,
				backgrounds: text,
				notes,
			})
			.strict()
			.optional(),
		captions: z
			.object({
				style: text,
				font: text,
				size: text,
				colour: text,
				background: text,
				position: text,
				safeArea: text,
				wordsPerLine: z.number().int().positive().optional(),
				oneLine: z.boolean().optional(),
				emphasis: text,
				animation: text,
				notes,
			})
			.strict()
			.optional(),
		sound: z
			.object({
				musicMood: text,
				musicLoudness: text,
				sfxStyle: text,
				signatureSounds: list,
				sourcesAndLicences: text,
				notes,
			})
			.strict()
			.optional(),
		titlesAndThumbnails: z
			.object({
				titlePatterns: list,
				thumbnailComposition: text,
				textRules: text,
				examples: list,
				notes,
			})
			.strict()
			.optional(),
		productionDefaults: z
			.object({
				defaultStyleId: text,
				defaultProductionMode: z
					.enum(["still", "animated-still", "ai-video", "code-drawn"])
					.optional(),
				allowedProductionModes: z
					.array(z.enum(["still", "animated-still", "ai-video", "code-drawn"]))
					.max(4)
					.default([]),
				aspectRatio: text,
				targetDuration: text,
				openartProjectId: z
					.string()
					.regex(/^[\w-]{1,100}$/)
					.optional(),
				openartProjectName: text,
				preferredModels: z.record(z.string(), z.string()).optional(),
				costCeiling: text,
				notes,
			})
			.strict()
			.optional(),
		examples: z
			.object({
				approvedScripts: list,
				referenceVideos: list,
				acceptedScenes: list,
				doPairs: list,
				dontPairs: list,
				notes,
			})
			.strict()
			.optional(),
		styles: z.array(styleSchema).min(1).max(20),
	})
	.strict();

export type Guideline = z.infer<typeof guidelineSchema>;

export const guidelineInputSchema = guidelineSchema
	.omit({ revision: true })
	.extend({ revision: z.number().int().nonnegative().optional() });

export function compileGuideline(
	guideline: Guideline,
	styleId = guideline.productionDefaults?.defaultStyleId,
) {
	const style =
		guideline.styles.find((item) => item.id === styleId) ?? guideline.styles[0];
	const voiceModel = guideline.narration?.voiceCast?.[0],
		story = guideline.storyAndHooks,
		editorial = guideline.editorial;
	// The form edits partial sections, so lists may be missing until saved.
	const characterLock = guideline.visualIdentity?.recurringCharacters
		?.map((character) => character.characterLock)
		.filter(Boolean)
		.join(" ");
	return [
		`Identity: ${guideline.identity.channelName}. ${guideline.identity.niche ?? ""} ${guideline.identity.viewerPromise ?? ""}`,
		`Audience: ${guideline.audience?.whoTheyAre ?? "not specified"}. Care about: ${guideline.audience?.whatTheyCareAbout ?? "not specified"}. Avoid: ${guideline.audience?.avoid ?? "not specified"}.`,
		`Style: ${style?.name ?? "not specified"}. ${style?.storyRules ?? ""} ${style?.visualPromptFragments?.join(" ") ?? ""}`,
		`Character lock: ${characterLock || "none specified"}`,
		`Voice: ${guideline.narration?.narratorPersona ?? "not specified"}. ${guideline.narration?.voiceCast?.map((voice) => `${voice.name} ${voice.languageAccent ?? ""} ${voice.deliveryNotes ?? ""}`).join("; ") ?? ""}`,
		`Production defaults: ${guideline.productionDefaults?.defaultProductionMode ?? "not specified"}; ${guideline.productionDefaults?.aspectRatio ?? ""}; ${guideline.productionDefaults?.targetDuration ?? ""}.`,
		pacingBrief(style?.pacing),
		story?.beats?.length && `Story beats: ${story.beats.join(" → ")}`,
		story?.hookType &&
			`Hook: ${story.hookType}${story.hookLength ? ` (${story.hookLength})` : ""}`,
		editorial?.principles?.length &&
			`Editorial rules: ${editorial.principles.join("; ")}`,
		guideline.narration?.scriptGuide &&
			`Voice model: ${[voiceModel?.provider, voiceModel?.model].filter(Boolean).join(" ") || "see narration"}. Write the voice performance with its writing guide (read_guideline narration → scriptGuide); keep the narration text itself free of audio tags.`,
		story?.developmentProcess &&
			`Episode development process (follow it before drafting): ${story.developmentProcess}`,
		"Full sections (good and bad hooks, examples, captions, sound): read_guideline.",
	]
		.filter(Boolean)
		.join("\n")
		.replaceAll(/ +/g, " ")
		.trim();
}

type GuidelineReference = z.infer<typeof guidelineReferenceSchema>;
const roleNames = {
	"character-sheet": "Character sheet",
	"style-sample": "Style sample",
	palette: "Colour palette",
	background: "Background reference",
	other: "Reference",
} as const;
const roleUses = {
	"character-sheet": "draw this character exactly as shown",
	"style-sample":
		"copy its drawing style, line weight and colours, not its characters or content",
	palette: "use its colours",
	background: "use it for the look of the setting",
	other: "use as described",
} as const;

function orderedReferences(guideline: Guideline) {
	const references = guideline.visualIdentity?.referenceImages ?? [];
	return referenceRoles
		.flatMap((role) =>
			references.filter((item) => (item.role ?? "style-sample") === role),
		)
		.slice(0, 14);
}

/** The label image jobs see, so the prompt can name each reference by its role. */
export function referenceLabel(reference: GuidelineReference) {
	const role = roleNames[reference.role ?? "style-sample"];
	return `${role}${reference.character ? `: ${reference.character}` : ""} (${reference.label})`.slice(
		0,
		200,
	);
}

/** References a project adopts when it selects this guideline: character sheets first, then style samples, palettes, backgrounds (OpenArt accepts up to 14). */
export function projectReferences(guideline: Guideline) {
	return orderedReferences(guideline).map((item) => ({
		id: item.id,
		type: "image" as const,
		url: item.url,
		label: referenceLabel(item),
	}));
}

export function imagePromptGuidance(guideline: Guideline, styleId?: string) {
	const style =
		guideline.styles.find((item) => item.id === styleId) ?? guideline.styles[0];
	return [
		guideline.visualIdentity?.recurringCharacters
			?.map((character) => character.characterLock)
			.filter(Boolean)
			.join(" "),
		guideline.visualIdentity?.illustrationStyle,
		...(guideline.visualIdentity?.promptFragments ?? []),
		...(style?.visualPromptFragments ?? []),
		`Negative constraints: ${(guideline.visualIdentity?.negativeConstraints ?? []).concat(style?.negativeConstraints ?? []).join(", ")}`,
		orderedReferences(guideline).length &&
			`Reference images: ${orderedReferences(guideline)
				.map(
					(item) =>
						`@${item.id} (${referenceLabel(item)}): ${roleUses[item.role ?? "style-sample"]}${item.note ? `, ${item.note}` : ""}`,
				)
				.join("; ")}.`,
	]
		.filter(Boolean)
		.join(" ");
}
