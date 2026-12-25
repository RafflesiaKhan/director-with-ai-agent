import type { SubtitleStyleOverrides } from "@/subtitles/types";

export type EditDefaults = {
	/** Longest the picture may stay unchanged. */
	stillLimitSeconds: number;
	transitionSeconds: number;
	soundGainDb: number;
	musicGainDb: number;
	minSoundGapSeconds: number;
	soundsPerSecond: number;
	punchScale: number;
	/** How far a still shot has pushed in by its end; 1 for none. */
	pushInScale: number;
	hookSeconds: number;
	/** How long a card or callout stays when no last word is given. */
	overlaySeconds: number;
};

/** Pacing for a fast short: something changes at least every 1.5 s. */
export const FAST_SHORT_DEFAULTS: EditDefaults = {
	stillLimitSeconds: 1.5,
	transitionSeconds: 0.4,
	soundGainDb: -18,
	musicGainDb: -20,
	minSoundGapSeconds: 0.25,
	soundsPerSecond: 1 / 1.5,
	punchScale: 1.12,
	pushInScale: 1.06,
	hookSeconds: 1.8,
	overlaySeconds: 2,
};

/** Vertical-video safe zone as fractions of the 1080x1920 frame. */
export const SAFE_ZONE = {
	top: 220 / 1920,
	bottom: 450 / 1920,
	side: 35 / 1080,
};

const SIDE_MARGIN = 0.08;
const BOX = {
	enabled: true,
	color: "#111111",
	paddingX: 48,
	paddingY: 30,
	cornerRadius: 40,
};

/** Hook and emphasis sit in the upper part of the frame, clear of the low captions. */
const UPPER = {
	verticalAlign: "top" as const,
	marginVerticalRatio: SAFE_ZONE.top + 0.06,
	marginLeftRatio: SIDE_MARGIN,
	marginRightRatio: SIDE_MARGIN,
};

/** A dark line round white or coloured words, in place of a box. */
export const TEXT_OUTLINE = { color: "#111111", widthRatio: 0.16 };

export const HOOK_STYLE: SubtitleStyleOverrides = {
	fontFamily: "Inter",
	fontSize: 9,
	color: "#FFFFFF",
	fontWeight: "bold",
	background: BOX,
	placement: UPPER,
};

export const EMPHASIS_STYLE: SubtitleStyleOverrides = {
	fontFamily: "Inter",
	fontSize: 11,
	color: "#FFD43B",
	fontWeight: "bold",
	background: { enabled: false, color: "#000000" },
	placement: UPPER,
};

export const SLAM_STYLE: SubtitleStyleOverrides = {
	fontFamily: "Inter",
	fontSize: 8,
	color: "#FFFFFF",
	fontWeight: "bold",
	background: { enabled: false, color: "#000000" },
	placement: {
		verticalAlign: "bottom",
		marginVerticalRatio: SAFE_ZONE.bottom + 0.02,
		marginLeftRatio: SIDE_MARGIN,
		marginRightRatio: SIDE_MARGIN,
	},
};
