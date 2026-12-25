import type { EditorTarget } from "./editor-tool-contract";
import type { z } from "zod";
import type { editorToolSchemas } from "./editor-tool-contract";

export type VoiceoverPlacement = z.infer<
	typeof editorToolSchemas.place_scene_voiceover
>;
export type FitClip = {
	id: string;
	trackId: string;
	name: string;
	type: string;
	startTime: number;
	duration: number;
	storySceneId?: string;
	blank?: boolean;
	animated?: boolean;
};
export function planVoiceoverFit(
	clips: readonly FitClip[],
	visualId: string,
	audioDuration: number,
) {
	const visual = clips.find((clip) => clip.id === visualId);
	if (
		!visual ||
		!["image", "graphic"].includes(visual.type) ||
		(visual.type === "graphic" && !visual.blank)
	)
		throw new Error(
			"Fit supports a linked still image or untouched blank placeholder only.",
		);
	if (visual.animated)
		throw new Error(
			"This scene has animation. Review its timing manually before extending it.",
		);
	if (
		!Number.isSafeInteger(audioDuration) ||
		audioDuration <= 0 ||
		clips.some(
			(clip) =>
				!Number.isSafeInteger(clip.startTime) ||
				clip.startTime < 0 ||
				!Number.isSafeInteger(clip.duration) ||
				clip.duration <= 0,
		) ||
		new Set(clips.map((clip) => clip.id)).size !== clips.length
	)
		throw new Error(
			"The timeline or measured audio has invalid timing or duplicate clips.",
		);
	if (audioDuration <= visual.duration)
		throw new Error(
			"The voiceover already fits; use normal voiceover placement.",
		);
	if (
		visual.storySceneId &&
		clips.some(
			(clip) =>
				clip.type === "audio" && clip.storySceneId === visual.storySceneId,
		)
	)
		throw new Error(
			"This scene already has linked audio. Inspect it before fitting another take.",
		);
	const boundary = visual.startTime + visual.duration,
		delta = audioDuration - visual.duration;
	for (const clip of clips)
		if (
			clip.id !== visualId &&
			clip.startTime < boundary &&
			clip.startTime + clip.duration > boundary
		)
			throw new Error(
				`“${clip.name}” spans the scene end. Adjust it manually before fitting narration.`,
			);
	if (
		!Number.isSafeInteger(boundary) ||
		!Number.isSafeInteger(visual.startTime + audioDuration)
	)
		throw new Error("The proposed timeline exceeds supported timing.");
	const moves = clips
		.filter((clip) => clip.id !== visualId && clip.startTime >= boundary)
		.map((clip) => ({ ...clip, newStartTime: clip.startTime + delta }));
	if (
		moves.some(
			(clip) => !Number.isSafeInteger(clip.newStartTime + clip.duration),
		)
	)
		throw new Error("The proposed timeline exceeds supported timing.");
	return { visualId, duration: audioDuration, delta, moves };
}
export type VoiceoverFitPlan = ReturnType<typeof planVoiceoverFit>;
export type VoiceoverFitSource = {
	placement: VoiceoverPlacement;
	clips: FitClip[];
	visualId: string;
	audioDuration: number;
	audioSeconds: number;
	ticksPerSecond: number;
	jobIdentity: string;
};
export type VoiceoverFitReview = {
	id: string;
	target: EditorTarget;
	sceneName: string;
	beforeSeconds: number;
	afterSeconds: number;
	audioSeconds: number;
	shiftSeconds: number;
	shifts: {
		id: string;
		name: string;
		fromSeconds: number;
		toSeconds: number;
	}[];
};

export function createVoiceoverFitAdapter(host: {
	target: () => EditorTarget;
	source: (input: {
		version: number;
		sceneId: string;
	}) => Promise<VoiceoverFitSource>;
	apply: (source: VoiceoverFitSource, plan: VoiceoverFitPlan) => unknown;
}) {
	let pending:
		| {
				review: VoiceoverFitReview;
				input: { version: number; sceneId: string };
				source: VoiceoverFitSource;
				plan: VoiceoverFitPlan;
		  }
		| undefined;
	const current = (target: EditorTarget) => {
		if (JSON.stringify(host.target()) !== JSON.stringify(target))
			throw new Error(
				"The project, scene or timeline changed. Review the timing again; nothing was applied.",
			);
	};
	return {
		review: async (
			input: { version: number; sceneId: string },
			signal?: AbortSignal,
		) => {
			pending = undefined;
			signal?.throwIfAborted();
			const target = host.target();
			const source = await host.source(input);
			signal?.throwIfAborted();
			current(target);
			const plan = planVoiceoverFit(
				source.clips,
				source.visualId,
				source.audioDuration,
			);
			const visual = source.clips.find((clip) => clip.id === source.visualId);
			if (!visual) throw new Error("The scene clip is missing.");
			const review: VoiceoverFitReview = {
				id: crypto.randomUUID(),
				target,
				sceneName: visual.name,
				beforeSeconds: visual.duration / source.ticksPerSecond,
				afterSeconds: plan.duration / source.ticksPerSecond,
				audioSeconds: source.audioSeconds,
				shiftSeconds: plan.delta / source.ticksPerSecond,
				shifts: plan.moves.map((clip) => ({
					id: clip.id,
					name: clip.name,
					fromSeconds: clip.startTime / source.ticksPerSecond,
					toSeconds: clip.newStartTime / source.ticksPerSecond,
				})),
			};
			pending = { review, input, source, plan };
			return review;
		},
		apply: async (id: string, signal?: AbortSignal) => {
			const saved = pending;
			if (!saved || saved.review.id !== id)
				throw new Error(
					"This timing review expired. Review it again before applying.",
				);
			pending = undefined;
			signal?.throwIfAborted();
			current(saved.review.target);
			const source = await host.source(saved.input);
			signal?.throwIfAborted();
			current(saved.review.target);
			if (JSON.stringify(source) !== JSON.stringify(saved.source))
				throw new Error(
					"The audio or saved job changed. Review timing again; nothing was applied.",
				);
			return host.apply(source, saved.plan);
		},
	};
}
