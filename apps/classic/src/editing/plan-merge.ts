import type { z } from "zod";
import type { editorToolSchemas } from "@/director/editor-tool-contract";
import { musicItemSchema } from "@/music/types";
import type { ProductionDraft } from "@/production/contract";
import {
	type Edit,
	type EditPlan,
	editPlanSchema,
	type PlanStyle,
} from "./contract";

/**
 * The next edit plan from the agent's save: the whole plan, or with `replaceScenes`
 * only those scenes' edits (captions and music stay unless the input has its own);
 * an empty `replaceScenes` keeps every scene and changes only captions or music.
 * Kept edits keep `enabled`; a null note keeps the earlier note, no style keeps the earlier style.
 * Validate the result with `editPlanSchema` (duplicate ids are an error there).
 */
export function mergeEditPlan(
	current: EditPlan | undefined,
	input: {
		note: string | null;
		replaceScenes: string[] | null;
		edits: Omit<Edit, "enabled">[];
		style?: PlanStyle;
	},
): EditPlan {
	const style = input.style ?? current?.style;
	const { replaceScenes } = input;
	const note = input.note ?? current?.note;
	const kept = replaceScenes
		? (current?.edits ?? []).filter((edit) =>
				edit.sceneId === undefined
					? !input.edits.some((item) => item.kind === edit.kind)
					: !replaceScenes.includes(edit.sceneId),
			)
		: [];
	return {
		version: (current?.version ?? 0) + 1,
		...(note !== undefined && { note }),
		...(style && { style }),
		edits: [
			...kept,
			...input.edits.map((edit) => ({ ...edit, enabled: true })),
		],
		...(current?.applied && { applied: current.applied }),
	};
}

/**
 * The plan `save_edit_plan` would store, or a refusal that changes nothing.
 * Refusals are a value, not an error, so the agent can fix them and save again
 * in the same turn.
 */
export function editPlanToSave(
	draft: ProductionDraft | undefined,
	input: z.infer<typeof editorToolSchemas.save_edit_plan>,
	findMusic: (id: string) => unknown,
	styles: PlanStyle[] = [],
): { plan: EditPlan } | { saved: false; error: string } {
	if (draft?.version !== input.version)
		return {
			saved: false,
			error: "The draft changed; read_draft again before saving the edit plan.",
		};
	const style =
		input.styleId === null
			? undefined
			: styles.find((item) => item.id === input.styleId);
	if (input.styleId !== null && !style)
		return {
			saved: false,
			error: `Style “${input.styleId}” is not one of read_edit_style's available styles.`,
		};
	const edits: Omit<Edit, "enabled">[] = [];
	for (const { musicId, ...fields } of input.edits) {
		const edit = Object.fromEntries(
			Object.entries({
				...fields,
				// search_sfx ids carry a catalogue prefix; the plan stores bare ids.
				sound: fields.sound?.replace(/^sfx-kit:/, "") ?? null,
				// Captions and music cover the whole video, so they never belong to a scene.
				sceneId:
					fields.kind === "captions" || fields.kind === "music"
						? null
						: fields.sceneId,
			}).filter(([, value]) => value !== null),
		) as unknown as Omit<Edit, "enabled">;
		if (musicId === null) {
			edits.push(edit);
			continue;
		}
		const music = musicItemSchema.safeParse(findMusic(musicId));
		if (!music.success)
			return {
				saved: false,
				error: `Music “${musicId}” was not found by search_music in this turn.`,
			};
		edits.push({ ...edit, music: music.data });
	}
	const outside = edits.find(
		(edit) =>
			input.replaceScenes &&
			edit.sceneId !== undefined &&
			!input.replaceScenes.includes(edit.sceneId),
	);
	if (outside)
		return {
			saved: false,
			error: `Edit “${outside.id}” is in a scene not named in replaceScenes.`,
		};
	const merged = mergeEditPlan(draft.editPlan, {
		note: input.note,
		replaceScenes: input.replaceScenes,
		edits,
		style,
	});
	const plan = editPlanSchema.safeParse(merged);
	if (!plan.success) {
		const issue = plan.error.issues[0];
		const [root, index, ...field] = issue.path;
		const named =
			root === "edits" && typeof index === "number" && field.length > 0
				? merged.edits[index]
				: undefined;
		return {
			saved: false,
			error: named
				? `Edit “${named.id}”: ${field.join(".")}: ${issue.message}`
				: `${issue.path.join(".")}: ${issue.message}`,
		};
	}
	return { plan: plan.data };
}
