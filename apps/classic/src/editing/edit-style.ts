import type { Production, ProductionDraft } from "@/production/contract";
import type { EditStyle, PlanStyle } from "./contract";
import { type EditDefaults, FAST_SHORT_DEFAULTS } from "./defaults";

/**
 * The three starters (plan 29 · E3). Fast short follows the plan's numbers; Story and
 * Calm short's still limit, emphasis and sound density are first guesses, tuned in E4.
 */
export const EDIT_STYLE_PRESETS: Record<
	Exclude<EditStyle["preset"], "custom">,
	{ name: string; values: EditStyle }
> = {
	"fast-short": {
		name: "Fast short",
		values: {
			preset: "fast-short",
			captions: "slam",
			emphasisPer10s: 3,
			kinds: [
				"captions",
				"hook",
				"emphasis",
				"zoom-punch",
				"transition",
				"sound",
				"music",
				"card",
				"callout",
			],
			sceneTransition: "push-left",
			soundsPer10s: 10 / 1.5,
			soundGainDb: -18,
			musicGainDb: -20,
			stillLimitSeconds: 1.5,
		},
	},
	"story-short": {
		name: "Story short",
		values: {
			preset: "story-short",
			captions: "karaoke",
			emphasisPer10s: 1,
			kinds: [
				"captions",
				"hook",
				"emphasis",
				"zoom-punch",
				"transition",
				"sound",
				"music",
				"card",
				"callout",
			],
			sceneTransition: "zoom",
			soundsPer10s: 2.5,
			soundGainDb: -18,
			musicGainDb: -20,
			stillLimitSeconds: 3,
		},
	},
	"calm-short": {
		name: "Calm short",
		values: {
			preset: "calm-short",
			captions: "sentence",
			emphasisPer10s: 0,
			kinds: ["captions", "hook", "transition", "music", "card"],
			sceneTransition: "dip",
			soundsPer10s: 0,
			soundGainDb: -18,
			musicGainDb: -20,
			stillLimitSeconds: 6,
		},
	},
};

/** A channel style's Editing section, as the project's guideline snapshot keeps it. */
export type ChannelEditStyle = {
	id: string;
	name: string;
	/** The guideline's default style, which a video follows unless another is picked. */
	isDefault: boolean;
	editing: EditStyle;
};

const starter = (preset: keyof typeof EDIT_STYLE_PRESETS): PlanStyle => ({
	id: preset,
	name: EDIT_STYLE_PRESETS[preset].name,
	values: EDIT_STYLE_PRESETS[preset].values,
});

/** Every style the creator or the agent can pick: the channel's first, then the starters. */
export function availableEditStyles(
	production: Production | undefined,
): PlanStyle[] {
	const channel = (production?.series?.guidelineSnapshot?.editStyles ?? []).map(
		(style) => ({
			id: `channel:${style.id}`,
			name: style.name,
			values: style.editing,
		}),
	);
	return [
		...channel,
		starter("fast-short"),
		starter("story-short"),
		starter("calm-short"),
	];
}

/**
 * The style a draft's plan follows: the one recorded on the plan, else the channel's
 * default style when it has an Editing section, else Fast short. `chosen` is false only for
 * the Fast short fallback, when nobody picked a style.
 */
export function resolveEditStyle(
	production: Production | undefined,
	draft: ProductionDraft | undefined,
): { style: PlanStyle; chosen: boolean } {
	const recorded = draft?.editPlan?.style;
	if (recorded) return { style: recorded, chosen: true };
	const channel = production?.series?.guidelineSnapshot?.editStyles?.find(
		(style) => style.isDefault,
	);
	if (channel)
		return {
			style: {
				id: `channel:${channel.id}`,
				name: channel.name,
				values: channel.editing,
			},
			chosen: true,
		};
	return { style: starter("fast-short"), chosen: false };
}

/** The numbers the resolver and the checks use for a style. */
export function editDefaults(style: EditStyle): EditDefaults {
	return {
		...FAST_SHORT_DEFAULTS,
		stillLimitSeconds: style.stillLimitSeconds,
		soundGainDb: style.soundGainDb,
		musicGainDb: style.musicGainDb,
		soundsPerSecond: style.soundsPer10s / 10,
	};
}
