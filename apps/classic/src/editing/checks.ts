import type { Edit, PlanStyle } from "./contract";
import type { EditDefaults } from "./defaults";
import type { EditContext, ResolvedEdits } from "./resolve";

const EPSILON = 1e-9;
const WORD_REPEAT_KINDS = ["emphasis", "zoom-punch", "sound"];

/** `m:ss.s`, e.g. 0:12.4. */
function clock(seconds: number) {
	const tenths = Math.round(seconds * 10);
	const minutes = Math.floor(tenths / 600);
	const rest = (tenths - minutes * 600) / 10;
	return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

/** Fails edits that break the pacing rules (their outputs are removed) and adds warnings. */
export function checkResolved({
	resolved,
	edits,
	context,
	defaults,
	style,
}: {
	resolved: ResolvedEdits;
	edits: Edit[];
	context: EditContext;
	defaults: EditDefaults;
	/** When given, edits that differ from it are warned about, never failed. */
	style?: PlanStyle;
}): ResolvedEdits {
	let current: ResolvedEdits = {
		texts: [...resolved.texts],
		keyframes: [...resolved.keyframes],
		transitions: [...resolved.transitions],
		sounds: [...resolved.sounds],
		music: [...resolved.music],
		overlays: [...resolved.overlays],
		statuses: resolved.statuses.map((status) => ({ ...status })),
		warnings: [...resolved.warnings],
	};

	const fail = (editId: string, reason: string) => {
		current = {
			...current,
			texts: current.texts.filter((item) => item.editId !== editId),
			keyframes: current.keyframes.filter((item) => item.editId !== editId),
			transitions: current.transitions.filter((item) => item.editId !== editId),
			sounds: current.sounds.filter((item) => item.editId !== editId),
			music: current.music.filter((item) => item.editId !== editId),
			overlays: current.overlays.filter((item) => item.editId !== editId),
			statuses: current.statuses.map((status) =>
				status.editId === editId ? { editId, ok: false, reason } : status,
			),
		};
	};
	const isOk = (editId: string) =>
		current.statuses.find((status) => status.editId === editId)?.ok === true;

	// Only the first captions edit is kept.
	for (const extra of edits
		.filter((edit) => edit.enabled && edit.kind === "captions")
		.slice(1))
		fail(extra.id, "Only one captions edit per plan.");

	// Only the first music edit is kept.
	for (const extra of edits
		.filter((edit) => edit.enabled && edit.kind === "music")
		.slice(1))
		fail(extra.id, "Only one music edit per plan.");

	// The same kind on three consecutive words of a scene.
	const wordEdits = edits
		.filter(
			(edit) =>
				WORD_REPEAT_KINDS.includes(edit.kind) &&
				edit.sceneId !== undefined &&
				edit.wordIndex !== undefined &&
				isOk(edit.id),
		)
		.sort((a, b) => (a.wordIndex ?? 0) - (b.wordIndex ?? 0));
	const keptWords = new Set<string>();
	for (const edit of wordEdits) {
		const key = (kind: string, sceneId?: string, index?: number) =>
			`${kind}|${sceneId}|${index}`;
		const index = edit.wordIndex as number;
		if (
			keptWords.has(key(edit.kind, edit.sceneId, index - 1)) &&
			keptWords.has(key(edit.kind, edit.sceneId, index - 2))
		) {
			fail(edit.id, `A third ${edit.kind} on consecutive words.`);
		} else {
			keptWords.add(key(edit.kind, edit.sceneId, index));
		}
	}

	// Sounds too close to the previous kept one.
	let previousSoundStart: number | undefined;
	for (const sound of [...current.sounds].sort((a, b) => a.start - b.start)) {
		const gap =
			previousSoundStart === undefined
				? undefined
				: sound.start - previousSoundStart;
		if (gap !== undefined && gap < defaults.minSoundGapSeconds - EPSILON) {
			fail(
				sound.editId,
				`Too close to another sound (${gap.toFixed(2)} s apart).`,
			);
		} else {
			previousSoundStart = sound.start;
		}
	}

	// Hook and emphasis texts, cards and callouts overlapping in time.
	const keptTexts: {
		editId: string;
		text: string;
		start: number;
		duration: number;
	}[] = [];
	const overlayTexts = [
		...current.texts.filter(
			(item) => item.role === "hook" || item.role === "emphasis",
		),
		...current.overlays,
	].sort((a, b) => a.start - b.start);
	for (const item of overlayTexts) {
		const clash = keptTexts.find(
			(other) =>
				item.start < other.start + other.duration - EPSILON &&
				other.start < item.start + item.duration - EPSILON,
		);
		if (clash) fail(item.editId, `Overlaps “${clash.text}”.`);
		else keptTexts.push(item);
	}

	const warnings: string[] = [];
	const placed = context.scenes.filter((scene) => scene.clip);

	// Nothing changes for longer than the still limit.
	for (const scene of placed) {
		const clip = scene.clip;
		if (!clip) continue;
		const inside = (time: number) =>
			time > clip.start + EPSILON && time < clip.end - EPSILON;
		const clipStarts = new Map<string, number>(
			[clip, ...scene.shots].map((span) => [
				`${span.trackId}|${span.elementId}`,
				span.start,
			]),
		);
		const punchStarts = new Set<string>();
		const times = [clip.start, clip.end];
		for (const shot of scene.shots)
			if (inside(shot.start)) times.push(shot.start);
		for (const text of [...current.texts, ...current.overlays])
			if (inside(text.start)) times.push(text.start);
		for (const key of [...current.keyframes].sort(
			(a, b) => a.localSeconds - b.localSeconds,
		)) {
			const id = `${key.editId}|${key.trackId}|${key.elementId}`;
			const start = clipStarts.get(`${key.trackId}|${key.elementId}`);
			if (punchStarts.has(id) || start === undefined) continue;
			punchStarts.add(id);
			const at = start + key.localSeconds;
			if (inside(at)) times.push(at);
		}
		times.sort((a, b) => a - b);
		for (let i = 1; i < times.length; i++) {
			const gap = times[i] - times[i - 1];
			if (gap > defaults.stillLimitSeconds + EPSILON) {
				warnings.push(
					`Nothing changes for ${gap.toFixed(1)} s from ${clock(times[i - 1])} in “${scene.name}”.`,
				);
			}
		}
	}

	// Too many sounds for the length.
	const totalSeconds = placed.reduce(
		(sum, scene) => sum + (scene.clip ? scene.clip.end - scene.clip.start : 0),
		0,
	);
	if (
		totalSeconds > 0 &&
		defaults.soundsPerSecond > 0 &&
		current.sounds.length / totalSeconds > defaults.soundsPerSecond + EPSILON
	) {
		const every = Math.round(100 / defaults.soundsPerSecond) / 100;
		warnings.push(
			`${current.sounds.length} sounds in ${totalSeconds.toFixed(1)} s is busier than one per ${every} s.`,
		);
	}

	if (style)
		warnings.push(
			...styleWarnings(
				style,
				edits.filter((edit) => isOk(edit.id)),
				totalSeconds,
			),
		);

	return { ...current, warnings: [...current.warnings, ...warnings] };
}

/** A transition edit that leaves the cut hard. */
const NO_TRANSITION = new Set(["hard", undefined]);

/**
 * Where the passing edits differ from the edit style. Only warnings: the creator's note
 * can ask for something the style leaves out, and the agent sees these and decides.
 */
export function styleWarnings(
	style: PlanStyle,
	edits: Edit[],
	totalSeconds: number,
): string[] {
	const { name, values } = style;
	const warnings: string[] = [];
	const unused = [
		...new Set(
			edits
				.map((edit) => edit.kind)
				.filter((kind) => !values.kinds.includes(kind)),
		),
	];
	if (unused.length)
		warnings.push(`${name} does not use ${unused.join(", ")} edits.`);
	const captions = edits.find((edit) => edit.kind === "captions");
	if (
		captions &&
		values.captions !== "none" &&
		captions.treatment !== values.captions
	)
		warnings.push(
			`${name} captions are ${values.captions}, not ${captions.treatment}.`,
		);
	if (
		!captions &&
		values.captions !== "none" &&
		values.kinds.includes("captions")
	)
		warnings.push(
			`${name} has ${values.captions} captions; the plan has none.`,
		);
	const punches = edits.filter(
		(edit) => edit.kind === "emphasis" || edit.kind === "zoom-punch",
	).length;
	const allowed = Math.ceil((values.emphasisPer10s * totalSeconds) / 10);
	if (totalSeconds > 0 && punches > allowed)
		warnings.push(
			`${punches} emphasis and zoom punches in ${totalSeconds.toFixed(1)} s; ${name} allows about ${allowed} (${values.emphasisPer10s} per 10 s).`,
		);
	for (const edit of edits) {
		if (
			edit.kind === "transition" &&
			!NO_TRANSITION.has(edit.transition) &&
			edit.transition !== values.sceneTransition
		)
			warnings.push(
				`Transition “${edit.id}” is ${edit.transition}; ${name} uses ${values.sceneTransition}.`,
			);
	}
	return warnings;
}
