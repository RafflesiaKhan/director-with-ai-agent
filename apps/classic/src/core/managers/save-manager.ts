import type { EditorCore } from "@/core";

type SaveManagerOptions = {
	debounceMs?: number;
};

export class SaveManager {
	private debounceMs: number;
	private isPaused = false;
	private isSaving = false;
	private currentSave: Promise<void> | null = null;
	private hasPendingSave = false;
	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private unsubscribeHandlers: Array<() => void> = [];

	constructor(
		private editor: EditorCore,
		{ debounceMs = 800 }: SaveManagerOptions = {},
	) {
		this.debounceMs = debounceMs;
	}

	start(): void {
		if (this.unsubscribeHandlers.length > 0) return;

		this.unsubscribeHandlers = [
			this.editor.scenes.subscribe(() => {
				this.markDirty();
			}),
			this.editor.timeline.subscribe(() => {
				this.markDirty();
			}),
		];
	}

	stop(): void {
		for (const unsubscribe of this.unsubscribeHandlers) {
			unsubscribe();
		}
		this.unsubscribeHandlers = [];
		this.clearTimer();
	}

	pause(): void {
		this.isPaused = true;
	}

	resume(): void {
		this.isPaused = false;
		if (this.hasPendingSave) {
			this.queueSave();
		}
	}

	markDirty({ force = false }: { force?: boolean } = {}): void {
		if (this.isPaused && !force) return;
		this.hasPendingSave = true;
		this.queueSave();
	}

	async flush({
		throwOnError = false,
	}: {
		throwOnError?: boolean;
	} = {}): Promise<void> {
		this.hasPendingSave = true;
		await this.saveNow({ throwOnError });
	}

	getIsDirty(): boolean {
		return this.hasPendingSave || this.isSaving;
	}

	private queueSave(): void {
		if (this.isSaving) return;
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
		}
		this.saveTimer = setTimeout(() => {
			void this.saveNow();
		}, this.debounceMs);
	}

	private async saveNow({
		throwOnError = false,
	}: {
		throwOnError?: boolean;
	} = {}): Promise<void> {
		if (this.currentSave) {
			try {
				await this.currentSave;
			} catch (error) {
				if (throwOnError) throw error;
				return;
			}
			return this.saveNow({ throwOnError });
		}
		if (!this.hasPendingSave) return;
		if (
			this.isPaused ||
			!this.editor.project.getActiveOrNull() ||
			this.editor.project.getIsLoading() ||
			this.editor.project.getMigrationState().isMigrating
		) {
			if (throwOnError)
				throw new Error(
					"The project cannot be saved while it is closed, paused or loading.",
				);
			return;
		}
		this.isSaving = true;
		this.hasPendingSave = false;
		this.clearTimer();
		const saving = this.editor.project.saveCurrentProject({
			throwOnError: true,
		});
		this.currentSave = saving;
		let failed = false;
		try {
			await saving;
		} catch (error) {
			failed = true;
			this.hasPendingSave = true;
			if (throwOnError) throw error;
		} finally {
			this.currentSave = null;
			this.isSaving = false;
			if (this.hasPendingSave && !failed) this.queueSave();
		}
	}

	private clearTimer(): void {
		if (!this.saveTimer) return;
		clearTimeout(this.saveTimer);
		this.saveTimer = null;
	}
}
