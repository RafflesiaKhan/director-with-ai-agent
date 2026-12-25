import type { Guideline } from "./schema";

export const humanPerspectiveGuideline: Guideline = {
	version: 1,
	id: "human-perspective",
	status: "ready",
	revision: 1,
	identity: {
		channelName: "HumanPerspective",
		niche: "calm psychologically informed stories",
		viewerPromise:
			"Understand yourself with more compassion and practical clarity.",
		emotionalPosition: "quiet, empathetic, reflective",
		languages: ["English"],
		platforms: ["YouTube"],
		notes: "One central question per video; explain, do not diagnose.",
	},
	audience: {
		whoTheyAre:
			"Reflective adults who recognize themselves in everyday emotional patterns.",
		whatTheyKnow:
			"They know the feeling but may not know the psychological framing.",
		whatTheyCareAbout:
			"Useful perspective, emotional safety and concrete next steps.",
		avoid: "Diagnosis, shame, urgency and overstated certainty.",
	},
	editorial: {
		principles: [
			"One central question per video",
			"Explain, do not diagnose",
			"Use evidence-aware and non-clinical language",
		],
		claimAndEvidence: "Name uncertainty and avoid universal claims.",
		sensitiveTopics: "Do not diagnose or imply treatment.",
	},
	storyAndHooks: {
		beats: [
			"recognizable pattern",
			"why it happens",
			"cost of the pattern",
			"three actionable anchors",
			"calming metaphor and community loop",
		],
		hookType: "A gentle but specific question that makes the viewer feel seen.",
		hookLength: "first 30 seconds",
		goodHooks: ["Why do you keep explaining yourself when nobody asked?"],
		badHooks: ["You have this disorder if you do this."],
		mainBodyPattern: "Pattern, mechanism, consequence, practical reframes.",
		endingPattern:
			"Permission, metaphor and low-pressure community invitation.",
		callToAction: "Invite viewers to share what resonated.",
		readingLevel: "plain spoken",
		sentenceLength: "short and breathable",
	},
	narration: {
		narratorPersona: "Calm, warm, psychologically informed companion.",
		voiceCast: [
			{
				name: "Narrator",
				languageAccent: "clear English",
				deliveryNotes: "Measured, intimate and never alarmist.",
			},
		],
		wordsPerSecond: 2.3,
		pronunciation: [],
		preferredApproach: "one continuous take when practical",
		fallbackRules: "Ask before silently substituting a voice.",
	},
	visualIdentity: {
		recurringCharacters: [
			{
				name: "Recurring hoodie character",
				canon:
					"Round white clay head, small black dot eyes, tiny simple nose, minimal mouth, chunky simple body and sage-green hoodie.",
				characterLock:
					"A consistent recurring character: round white clay head, small black dot eyes, tiny simple nose, minimal mouth, chunky simple body, sage-green hoodie; preserve proportions across every scene.",
				expressions: ["thoughtful", "overwhelmed", "relieved", "curious"],
			},
		],
		referenceImages: [],
		palette: ["muted sage green", "beige", "warm grey", "light blue"],
		illustrationStyle:
			"real 3D claymation with visible clay grain, fingerprints, rounded handmade forms and soft even studio lighting",
		promptFragments: [
			"physically clay-made",
			"uncluttered everyday environment",
			"medium shot or close-up",
			"clean space for captions",
		],
		negativeConstraints: [
			"flat 2D illustration",
			"anime",
			"photorealistic humans",
			"neon colours",
			"busy backgrounds",
			"crowds",
			"readable text",
		],
		composition: "Keep clean caption-safe space.",
		backgrounds: "Simple, quiet everyday environments.",
	},
	captions: {
		style: "static one-line captions",
		position: "lower third",
		safeArea: "mobile-safe",
		oneLine: true,
		emphasis: "subtle emphasis only",
	},
	sound: {
		musicMood: "quiet and warm",
		musicLoudness: "well under narration",
		sfxStyle: "sparse and restrained",
		signatureSounds: [],
	},
	titlesAndThumbnails: {
		titlePatterns: [
			"Why you [recognizable habit]",
			"The quiet reason [pattern]",
		],
		thumbnailComposition:
			"One expressive clay character with generous negative space",
		textRules: "Few words, no diagnosis",
		examples: [],
	},
	productionDefaults: {
		defaultStyleId: "clay-story",
		defaultProductionMode: "still",
		allowedProductionModes: ["still", "animated-still"],
		aspectRatio: "16:9",
		targetDuration: "3 minutes",
	},
	examples: {
		approvedScripts: [],
		referenceVideos: [],
		acceptedScenes: [],
		doPairs: ["specific and compassionate"],
		dontPairs: ["universal diagnosis"],
	},
	styles: [
		{
			id: "clay-story",
			name: "Clay story",
			storyRules:
				"Use a calm narrative with one emotionally recognizable turn per scene.",
			visualPromptFragments: ["handmade stop-motion feel", "soft studio light"],
			negativeConstraints: ["digital-looking render", "glossy CGI"],
		},
	],
};

export const popyGuideline: Guideline = {
	version: 1,
	id: "popy",
	status: "ready",
	revision: 1,
	identity: {
		channelName: "Popy the Panda",
		niche: "warm modern animal fables",
		viewerPromise:
			"A gentle adventure with a lesson earned through consequences.",
		emotionalPosition: "warm, curious and comedic",
		languages: ["English"],
		platforms: ["YouTube"],
	},
	visualIdentity: {
		recurringCharacters: [
			{
				name: "Popy",
				canon:
					"Curious, warm, impulsive and loyal panda-like red panda character.",
				characterLock:
					"Preserve Popy's supplied visual reference and returning design.",
				expressions: ["curious", "confused", "relieved"],
			},
			{
				name: "Mimi",
				canon: "Practical loyal field mouse best friend carrying chili flakes.",
				characterLock: "Keep Mimi a small practical field mouse.",
				expressions: ["practical", "concerned"],
			},
		],
		referenceImages: [],
		palette: ["lush green", "warm golden light"],
		illustrationStyle: "warm storybook animal adventure",
		promptFragments: ["Bamboo Valley", "Popy's bamboo house"],
		negativeConstraints: ["unrelated species redesign"],
	},
	storyAndHooks: {
		beats: ["fable setup", "consequence", "earned lesson", "journal close"],
		hookType: "A curious problem",
		goodHooks: [],
		badHooks: [],
		mainBodyPattern: "Adventure and consequence",
		endingPattern: "Popy writes in his journal",
		callToAction: "Gentle audience takeaway",
	},
	narration: {
		narratorPersona: "Warm performed story with naturally attributed dialogue.",
		voiceCast: [{ name: "Narrator", deliveryNotes: "Warm and playful." }],
		pronunciation: [],
		preferredApproach: "per scene or continuous take",
	},
	productionDefaults: {
		defaultStyleId: "warm-fable",
		defaultProductionMode: "still",
		allowedProductionModes: ["still", "animated-still"],
		aspectRatio: "16:9",
		targetDuration: "8 minutes",
	},
	styles: [
		{
			id: "warm-fable",
			name: "Warm fable",
			storyRules:
				"Earn the lesson through consequences rather than mid-story moralizing.",
			visualPromptFragments: ["warm golden light", "friendly animal community"],
			negativeConstraints: ["moralizing exposition"],
		},
	],
};

export const seedGuidelines = {
	[humanPerspectiveGuideline.id]: humanPerspectiveGuideline,
	[popyGuideline.id]: popyGuideline,
};
