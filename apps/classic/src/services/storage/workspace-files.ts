import { createHash, randomUUID } from "node:crypto";
import {
	mkdir,
	open,
	readFile,
	readdir,
	rename,
	rm,
	statfs,
	unlink,
} from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";

export const MAX_WORKSPACE_JSON = 16 * 1024 * 1024;
export const MAX_WORKSPACE_FILE = 2 * 1024 * 1024 * 1024;
export class WorkspaceError extends Error {
	constructor(
		message: string,
		public status: number,
	) {
		super(message);
	}
}
type RecordData = {
	key: string;
	revision: string;
	value?: unknown;
	file?: {
		name: string;
		type: string;
		lastModified: number;
		bytes: number;
		path: string;
	};
};
export class FileWorkspace {
	constructor(private root: string) {}
	private directory(namespace: string) {
		if (
			!/^(?:projects|saved-sounds|director|brands|media-(?:metadata|files)-[a-zA-Z0-9_-]{1,200})$/.test(
				namespace,
			)
		)
			throw new WorkspaceError("Invalid workspace collection.", 400);
		return join(this.root, namespace);
	}
	private path(namespace: string, key: string) {
		if (!key || key.length > 2000)
			throw new WorkspaceError("Invalid workspace key.", 400);
		return join(
			this.directory(namespace),
			`${createHash("sha256").update(key).digest("hex")}.json`,
		);
	}
	async list(namespace: string) {
		const directory = this.directory(namespace);
		try {
			const records = await Promise.all(
				(await readdir(directory))
					.filter((name) => /^[a-f0-9]{64}\.json$/.test(name))
					.map(async (name) => {
						const record: RecordData = JSON.parse(
							await readFile(join(directory, name), "utf8"),
						);
						if (
							!record ||
							typeof record.key !== "string" ||
							typeof record.revision !== "string" ||
							this.path(namespace, record.key) !== join(directory, name)
						)
							throw new Error("Corrupt workspace record.");
						return record;
					}),
			);
			return records.map((record) => record.key);
		} catch (cause) {
			if ((cause as NodeJS.ErrnoException).code === "ENOENT") return [];
			throw cause;
		}
	}
	async get(namespace: string, key: string): Promise<RecordData | null> {
		try {
			const record: RecordData = JSON.parse(
				await readFile(this.path(namespace, key), "utf8"),
			);
			if (
				!record ||
				record.key !== key ||
				typeof record.revision !== "string" ||
				!record.revision
			)
				throw new Error("Corrupt workspace record.");
			return record;
		} catch (cause) {
			if ((cause as NodeJS.ErrnoException).code === "ENOENT") return null;
			throw cause;
		}
	}
	private async mutate<T>(
		namespace: string,
		key: string,
		expected: string | null,
		work: (path: string, previous: RecordData | null) => Promise<T>,
	) {
		const path = this.path(namespace, key);
		await mkdir(this.directory(namespace), { recursive: true, mode: 0o700 });
		// shortcut: crash-left lock folders fail closed; inspect them before manual recovery.
		const lock = `${path}.lock`;
		try {
			await mkdir(lock, { mode: 0o700 });
		} catch (cause) {
			if ((cause as NodeJS.ErrnoException).code === "EEXIST")
				throw new WorkspaceError("Workspace record busy.", 409);
			throw cause;
		}
		try {
			const previous = await this.get(namespace, key);
			if (!expected || expected !== (previous?.revision ?? "missing"))
				throw new WorkspaceError(
					"Workspace changed; reopen before saving.",
					409,
				);
			return await work(path, previous);
		} finally {
			await rm(lock, { recursive: true });
		}
	}
	private async commit(path: string, record: RecordData) {
		const temporary = `${path}.${randomUUID()}.tmp`;
		const handle = await open(temporary, "wx", 0o600);
		try {
			await handle.writeFile(JSON.stringify(record));
			await handle.sync();
		} finally {
			await handle.close();
		}
		try {
			await rename(temporary, path);
		} finally {
			await unlink(temporary).catch(() => {});
		}
	}
	set(namespace: string, key: string, expected: string | null, value: unknown) {
		return this.mutate(namespace, key, expected, async (path) => {
			const record: RecordData = { key, revision: randomUUID(), value };
			await this.commit(path, record);
			return record.revision;
		});
	}
	remove(namespace: string, key: string, expected: string | null) {
		return this.mutate(namespace, key, expected, async (path, previous) => {
			await unlink(path).catch((cause: NodeJS.ErrnoException) => {
				if (cause.code !== "ENOENT") throw cause;
			});
			if (previous?.file)
				await unlink(join(this.directory(namespace), previous.file.path));
		});
	}
	setFile(
		namespace: string,
		key: string,
		expected: string | null,
		stream: ReadableStream<Uint8Array>,
		file: { name: string; type: string; lastModified: number },
	) {
		return this.mutate(namespace, key, expected, async (path, previous) => {
			if (previous)
				throw new WorkspaceError("Existing media cannot be overwritten.", 409);
			const revision = randomUUID(),
				blobName = `${revision}.blob`,
				blobPath = join(this.directory(namespace), blobName);
			let bytes = 0;
			const handle = await open(blobPath, "wx", 0o600);
			const reader = stream.getReader();
			try {
				while (true) {
					const { value, done } = await reader.read();
					if (done) break;
					bytes += value.length;
					if (bytes > MAX_WORKSPACE_FILE)
						throw new WorkspaceError("Media exceeds 2 GiB.", 413);
					await handle.writeFile(value);
				}
				if (!bytes) throw new WorkspaceError("Empty media file.", 400);
				await handle.sync();
			} catch (cause) {
				await reader.cancel().catch(() => {});
				await unlink(blobPath).catch(() => {});
				throw cause;
			} finally {
				reader.releaseLock();
				await handle.close();
			}
			try {
				await this.commit(path, {
					key,
					revision,
					file: { ...file, bytes, path: blobName },
				});
			} catch (cause) {
				await unlink(blobPath).catch(() => {});
				throw cause;
			}
			return revision;
		});
	}
	async fileResponse(namespace: string, record: RecordData) {
		const file = record.file;
		if (!file || !/^[a-f0-9-]{36}\.blob$/.test(file.path))
			throw new Error("Invalid saved media.");
		const handle = await open(join(this.directory(namespace), file.path), "r");
		return new Response(
			Readable.toWeb(handle.createReadStream()) as unknown as ReadableStream,
			{
				headers: {
					"Content-Type": file.type,
					"Content-Length": String(file.bytes),
					"X-File-Name": encodeURIComponent(file.name),
					"X-Last-Modified": String(file.lastModified),
					ETag: record.revision,
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff",
				},
			},
		);
	}
	async availableBytes() {
		await mkdir(this.root, { recursive: true, mode: 0o700 });
		const stats = await statfs(this.root);
		return Math.max(0, stats.bavail * stats.bsize - 50 * 1024 * 1024);
	}
}
