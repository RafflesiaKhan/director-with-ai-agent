import { Command, type CommandResult } from "@/commands/base-command";
import { EditorCore } from "@/core";
import { productionSchema, type Production } from "@/production/contract";

export class UpdateProductionCommand extends Command {
	private previous: Production | undefined;
	private projectId: string | undefined;
	constructor(private production: Production) {
		super();
	}
	execute(): CommandResult | undefined {
		const editor = EditorCore.getInstance();
		const project = editor.project.getActive();
		if (!project) throw new Error("No active project.");
		const production = productionSchema.parse(this.production);
		this.previous = project.production;
		this.projectId = project.metadata.id;
		editor.project.setActiveProject({
			project: {
				...project,
				production,
				metadata: { ...project.metadata, updatedAt: new Date() },
			},
		});
		editor.save.markDirty();
		return undefined;
	}
	undo(): void {
		// A placement batch can fail before this command executes.
		if (!this.projectId) return;
		const editor = EditorCore.getInstance();
		const project = editor.project.getActive();
		if (!project || project.metadata.id !== this.projectId)
			throw new Error("Cannot undo a draft in a different project.");
		editor.project.setActiveProject({
			project: {
				...project,
				production: this.previous,
				metadata: { ...project.metadata, updatedAt: new Date() },
			},
		});
		editor.save.markDirty();
	}
}
