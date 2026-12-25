import { join } from "node:path";
import { FileWorkspace } from "@/services/storage/workspace-files";
import { guidelineInputSchema, guidelineSchema } from "./schema";
import { seedGuidelines } from "./seeds";

const store = () =>
	new FileWorkspace(
		process.env.OPENCUT_WORKSPACE_DIR ||
			join(process.cwd(), ".opencut-workspace"),
	);
export async function listGuidelines() {
	return [
		...new Set([
			...(await store().list("brands")).filter(
				(key) => !key.includes("/revisions/"),
			),
			...Object.keys(seedGuidelines),
		]),
	];
}
const revisionKey = (id: string, revision: number) =>
	`${id}/revisions/${revision}`;

export async function readGuideline(id: string, revision?: number) {
	const record = await store().get(
		"brands",
		revision === undefined ? id : revisionKey(id, revision),
	);
	const seed = seedGuidelines[id as keyof typeof seedGuidelines];
	// An unsaved seed has no revision file; it is its own ready revision.
	const unsavedSeed =
		seed &&
		(revision === undefined ||
			(revision === seed.revision && !(await store().get("brands", id))));
	return record
		? {
				guideline: guidelineSchema.parse(record.value),
				storageRevision: record.revision,
			}
		: unsavedSeed
			? { guideline: seed, storageRevision: "seed" }
			: null;
}
export async function saveGuideline(
	id: string,
	value: unknown,
	expected: string | null,
) {
	const current = await store().get("brands", id);
	const guideline = guidelineInputSchema.parse(value);
	const expectedStorageRevision = expected === "seed" ? "missing" : expected;
	const currentRevision = current
		? guidelineSchema.parse(current.value).revision
		: 0;
	const next = {
		...guideline,
		id,
		revision:
			guideline.status === "ready" ? currentRevision + 1 : currentRevision,
	};
	const saved = await store().set("brands", id, expectedStorageRevision, next);
	if (next.status === "ready")
		await store().set(
			"brands",
			revisionKey(id, next.revision),
			"missing",
			next,
		);
	return {
		guideline: next,
		storageRevision: saved,
	};
}
