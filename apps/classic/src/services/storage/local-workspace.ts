import type { StorageAdapter } from "./types";

export function isLocalWorkspace() {
	return (
		// Same opt-in as the server's localProviderRequest, so both sides agree.
		process.env.NEXT_PUBLIC_OPENCUT_LOCAL === "1" &&
		typeof window !== "undefined" &&
		["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
	);
}

export class LocalWorkspaceAdapter<T> implements StorageAdapter<T> {
	private revisions = new Map<string, string>();
	private operations = new Map<string, Promise<unknown>>();
	private serial<V>(key: string, work: () => Promise<V>): Promise<V> {
		const next = (this.operations.get(key) ?? Promise.resolve())
			.catch(() => {})
			.then(work);
		this.operations.set(key, next);
		const cleanup = () => {
			if (this.operations.get(key) === next) this.operations.delete(key);
		};
		void next.then(cleanup, cleanup);
		return next;
	}
	constructor(private namespace: string) {}
	private url(key?: string) {
		const query = new URLSearchParams({ namespace: this.namespace });
		if (key !== undefined) query.set("key", key);
		return `/api/local-workspace?${query}`;
	}
	private async request(key?: string, init?: RequestInit) {
		const response = await fetch(this.url(key), {
			...init,
			cache: "no-store",
			headers: { ...init?.headers, "X-OpenCut-Workspace": "1" },
		});
		if (
			!response.ok &&
			!(
				response.status === 404 &&
				key !== undefined &&
				(init?.method ?? "GET") === "GET"
			)
		) {
			if (response.status === 409)
				throw new Error(
					"This workspace record changed in another editor or is busy. Reopen the project before editing or generating again; nothing was overwritten.",
				);
			throw new Error(
				"The local workspace could not be read or saved. Check the local server and disk before continuing.",
			);
		}
		return response;
	}
	get(key: string): Promise<T | null> {
		return this.serial(key, async () => {
			const response = await this.request(key);
			if (response.status === 404) {
				this.revisions.set(key, "missing");
				return null;
			}
			this.revisions.set(key, response.headers.get("ETag") ?? "missing");
			return response.json();
		});
	}
	set(key: string, value: T) {
		return this.serial(key, async () => {
			const response = await this.request(key, {
				method: "PUT",
				headers: {
					"Content-Type": "application/json",
					"If-Match": this.revisions.get(key) ?? "missing",
				},
				body: JSON.stringify(value),
			});
			this.revisions.set(key, response.headers.get("ETag") ?? "missing");
		});
	}
	remove(key: string) {
		return this.serial(key, async () => {
			if (!this.revisions.has(key)) {
				const current = await this.request(key);
				this.revisions.set(
					key,
					current.status === 404
						? "missing"
						: (current.headers.get("ETag") ?? "missing"),
				);
				await current.body?.cancel();
			}
			await this.request(key, {
				method: "DELETE",
				headers: { "If-Match": this.revisions.get(key) ?? "missing" },
			});
			this.revisions.set(key, "missing");
		});
	}
	async list(): Promise<string[]> {
		return (await (await this.request()).json()).keys;
	}
	async getAll(): Promise<T[]> {
		const values: T[] = [];
		for (const key of await this.list()) {
			const value = await this.get(key);
			if (value !== null) values.push(value);
		}
		return values;
	}
	async clear() {
		for (const key of await this.list()) await this.remove(key);
	}
}

export class LocalWorkspaceFiles implements StorageAdapter<File> {
	private records: LocalWorkspaceAdapter<never>;
	constructor(private namespace: string) {
		this.records = new LocalWorkspaceAdapter(namespace);
	}
	private url(key: string) {
		return `/api/local-workspace?${new URLSearchParams({ namespace: this.namespace, key })}`;
	}
	async get(key: string): Promise<File | null> {
		const response = await fetch(this.url(key), {
			cache: "no-store",
			headers: { "X-OpenCut-Workspace": "1" },
		});
		if (response.status === 404) return null;
		if (!response.ok)
			throw new Error("Could not load media from the local workspace.");
		const name = decodeURIComponent(
			response.headers.get("X-File-Name") ?? "media",
		);
		return new File([await response.blob()], name, {
			type: response.headers.get("Content-Type") ?? "application/octet-stream",
			lastModified: Number(response.headers.get("X-Last-Modified")),
		});
	}
	async set(key: string, file: File) {
		const response = await fetch(this.url(key), {
			method: "PUT",
			headers: {
				"X-OpenCut-Workspace": "1",
				"Content-Type": file.type || "application/octet-stream",
				"X-File-Name": encodeURIComponent(file.name),
				"X-Last-Modified": String(file.lastModified),
				"If-Match": "missing",
			},
			body: file,
		});
		if (!response.ok)
			throw new Error(
				"Could not save media to the local workspace. Existing files were preserved.",
			);
	}
	async remove(key: string) {
		const existing = await fetch(this.url(key), {
			cache: "no-store",
			headers: { "X-OpenCut-Workspace": "1" },
		});
		if (existing.status === 404) return;
		if (!existing.ok)
			throw new Error("Could not inspect saved media before deletion.");
		const revision = existing.headers.get("ETag");
		await existing.body?.cancel();
		const response = await fetch(this.url(key), {
			method: "DELETE",
			headers: {
				"X-OpenCut-Workspace": "1",
				"If-Match": revision ?? "missing",
			},
		});
		if (!response.ok)
			throw new Error("Saved media changed; nothing was deleted.");
	}
	list() {
		return this.records.list();
	}
	async clear() {
		for (const key of await this.list()) await this.remove(key);
	}
}

export type JournalStorage = {
	getItem: (key: string) => string | null | Promise<string | null>;
	setItem: (key: string, value: string) => void | Promise<void>;
	keys?: () => string[] | Promise<string[]>;
	length?: number;
	key?: (index: number) => string | null;
};
export function journalStorage(): JournalStorage {
	if (!isLocalWorkspace()) return localStorage;
	const adapter = new LocalWorkspaceAdapter<string>("director");
	return {
		getItem: (key) => adapter.get(key),
		setItem: (key, value) => adapter.set(key, value),
		keys: () => adapter.list(),
	};
}
