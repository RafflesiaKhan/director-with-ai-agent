"use client";
import { useRef, useState } from "react";
import { UpdateProductionCommand } from "@/commands/project/update-production";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useEditor } from "@/editor/use-editor";
import type { ProductionDraft } from "@/production/contract";
import { applyEditPlan, previewEditPlan } from "./apply";
import { availableEditStyles, resolveEditStyle } from "./edit-style";
import {
	editRowLabel,
	liveDraft,
	withEditEnabled,
	withEditPlan,
} from "./plan-state";

export function EditPlanPanel({ draft }: { draft?: ProductionDraft }) {
	const editor = useEditor();
	// Re-render on timeline changes, so the preview below is never stale.
	useEditor((core) => core.scenes.getActiveSceneOrNull()?.tracks);
	const [busy, setBusy] = useState(false);
	const [message, setMessage] = useState("");
	const controller = useRef<AbortController | null>(null);
	const production = useEditor(
		(core) => core.project.getActiveOrNull()?.production,
	);
	const plan = draft?.editPlan;

	if (!draft)
		return (
			<section
				aria-label="Edit plan"
				className="flex flex-col gap-1 rounded-md border p-2 text-xs"
			>
				<p className="font-medium">Edit plan</p>
				<p className="text-muted-foreground">
					No production draft yet. Ask the Director for one first.
				</p>
			</section>
		);

	const styles = availableEditStyles(production);
	const { style, chosen } = resolveEditStyle(production, draft);
	/** One undoable update that records the style on the plan, making an empty plan if needed. */
	const pickStyle = (id: string) => {
		const picked = styles.find((item) => item.id === id);
		const live = editor.project.getActive().production;
		if (!picked || !live) return;
		const current = live.drafts.find(
			(item) => item.version === draft.version,
		)?.editPlan;
		editor.command.execute({
			command: new UpdateProductionCommand(
				withEditPlan(live, draft.version, {
					...(current ?? { version: 1, edits: [] }),
					style: picked,
				}),
			),
		});
	};
	const stylePicker = (
		<label className="flex flex-col gap-1">
			<span className="font-medium">Edit style</span>
			<select
				className="h-8 rounded-md border bg-input px-2"
				value={chosen ? style.id : ""}
				disabled={busy}
				onChange={(event) => pickStyle(event.target.value)}
			>
				{!chosen && <option value="">Not chosen (Fast short)</option>}
				{styles.map((item) => (
					<option key={item.id} value={item.id}>
						{item.id.startsWith("channel:")
							? `Channel · ${item.name}`
							: item.name}
					</option>
				))}
			</select>
		</label>
	);

	if (!plan?.edits.length)
		return (
			<section
				aria-label="Edit plan"
				className="flex flex-col gap-1 rounded-md border p-2 text-xs"
			>
				<p className="font-medium">Edit plan</p>
				{stylePicker}
				<p className="text-muted-foreground">
					No edits yet. Pick a style, or ask the Editor to suggest one, then ask
					it for a plan, with or without a note.
				</p>
			</section>
		);

	/** One undoable update that turns a single edit on or off. */
	const toggle = (editId: string, enabled: boolean) => {
		try {
			const production = editor.project.getActive().production;
			if (!production) throw new Error("There is no production draft.");
			const live = liveDraft(production, draft.version).editPlan;
			if (!live) return;
			editor.command.execute({
				command: new UpdateProductionCommand(
					withEditPlan(
						production,
						draft.version,
						withEditEnabled(live, editId, enabled),
					),
				),
			});
		} catch (cause) {
			setMessage(
				cause instanceof Error ? cause.message : "Could not change the plan.",
			);
		}
	};

	let preview: ReturnType<typeof previewEditPlan> | null = null;
	let previewError = "";
	try {
		preview = previewEditPlan(editor, draft);
	} catch (cause) {
		previewError =
			cause instanceof Error ? cause.message : "Could not check the plan.";
	}
	const statuses = new Map(
		preview?.statuses.map((status) => [status.editId, status]),
	);
	const passing = preview?.statuses.filter((status) => status.ok).length ?? 0;
	const sceneName = (sceneId?: string) => {
		const scene = draft.scenes.find((item) => item.id === sceneId);
		return scene ? (scene.name ?? scene.id) : "All scenes";
	};

	const run = async () => {
		controller.current = new AbortController();
		setBusy(true);
		setMessage("");
		try {
			const result = await applyEditPlan(
				editor,
				draft,
				controller.current.signal,
			);
			setMessage(
				`Applied ${result.applied} edits. Undo removes them; applying again replaces them.`,
			);
		} catch (cause) {
			setMessage(cause instanceof Error ? cause.message : "Apply failed.");
		} finally {
			setBusy(false);
		}
	};

	return (
		<section
			aria-label="Edit plan"
			className="flex flex-col gap-1 rounded-md border p-2 text-xs"
		>
			<p className="font-medium">Edit plan</p>
			{stylePicker}
			{plan.note && <p className="text-muted-foreground">{plan.note}</p>}
			{previewError && <p role="status">{previewError}</p>}
			<ul className="flex flex-col gap-1">
				{plan.edits.map((edit) => {
					const status = statuses.get(edit.id);
					const failed = status?.ok === false;
					return (
						<li
							key={edit.id}
							className={
								failed || !edit.enabled
									? "text-muted-foreground flex items-start gap-2"
									: "flex items-start gap-2"
							}
						>
							<Checkbox
								id={`edit-${edit.id}`}
								className="mt-0.5"
								checked={edit.enabled}
								disabled={busy}
								onCheckedChange={(checked) => toggle(edit.id, checked === true)}
							/>
							<label htmlFor={`edit-${edit.id}`} className="min-w-0">
								<span className="break-words">
									{editRowLabel(edit, sceneName(edit.sceneId))}
								</span>
								{failed && status.reason && (
									<span className="block">{status.reason}</span>
								)}
							</label>
						</li>
					);
				})}
			</ul>
			{preview?.warnings.map((warning) => (
				<p key={warning} className="text-muted-foreground">
					{warning}
				</p>
			))}
			<Button
				size="sm"
				variant="outline"
				disabled={busy || !preview || passing === 0}
				onClick={run}
			>
				{busy ? "Applying…" : `Apply edits (${passing})`}
			</Button>
			{message && <p role="status">{message}</p>}
		</section>
	);
}
