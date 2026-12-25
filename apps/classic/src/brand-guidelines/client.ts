import type { GuidelineSnapshot } from "@/director/illustration-plan";
import {
	compileGuideline,
	type Guideline,
	imagePromptGuidance,
} from "./schema";

const headers = { "X-OpenCut-Workspace": "1" };

/** Reads a guideline from the local workspace (bundled seeds on hosted builds); a ready revision when given. */
export async function readGuideline(id: string, revision?: number) {
	const query = new URLSearchParams({ id });
	if (revision) query.set("revision", String(revision));
	const response = await fetch(`/api/brand-guidelines?${query}`, { headers });
	if (!response.ok) {
		const available = await listGuidelines().catch(() => []);
		throw new Error(
			`Guideline "${id}"${revision ? ` revision ${revision}` : ""} was not found. Available: ${available.map((item) => `${item.id} (${item.name})`).join(", ") || "none"}.`,
		);
	}
	return (await response.json()) as Guideline;
}

/** The newest ready revision; a guideline never marked ready pins its draft (revision 0). */
export async function readLatestReady(id: string) {
	const current = await readGuideline(id);
	// Draft saves keep the last ready revision number, so the draft is not that revision's content.
	return current.status === "draft" && current.revision > 0
		? readGuideline(id, current.revision)
		: current;
}

/** The newest ready revision when it is later than the one the project pinned. */
export async function newerRevision(id: string, pinned: number) {
	const current = await readGuideline(id).catch(() => null);
	return current && current.revision > pinned ? current.revision : null;
}

export async function listGuidelines() {
	const response = await fetch("/api/brand-guidelines", { headers });
	if (!response.ok) throw new Error("Could not list guidelines.");
	const { ids } = (await response.json()) as { ids: string[] };
	const loaded = await Promise.all(
		ids.map((id) =>
			fetch(`/api/brand-guidelines?id=${encodeURIComponent(id)}`, { headers })
				.then((item) => (item.ok ? (item.json() as Promise<Guideline>) : null))
				.catch(() => null),
		),
	);
	return loaded
		.filter((item): item is Guideline => Boolean(item))
		.map((item) => ({
			id: item.id,
			name: item.identity.channelName,
			status: item.status,
			revision: item.revision,
		}));
}

export function guidelineSnapshot(guideline: Guideline): GuidelineSnapshot {
	const voice = guideline.narration?.voiceCast?.[0];
	const style =
		guideline.styles.find(
			(item) => item.id === guideline.productionDefaults?.defaultStyleId,
		) ?? guideline.styles[0];
	const editStyles = [
		...(style ? [style] : []),
		...guideline.styles.filter((item) => item !== style),
	].flatMap((item) =>
		item.editing
			? [
					{
						id: item.id,
						name: item.name,
						isDefault: item === style,
						editing: item.editing,
					},
				]
			: [],
	);
	return {
		id: guideline.id,
		revision: guideline.revision,
		channelName: guideline.identity.channelName,
		brief: compileGuideline(guideline),
		imageGuidance: imagePromptGuidance(guideline),
		...(style?.pacing ? { pacing: style.pacing } : {}),
		...(editStyles.length ? { editStyles } : {}),
		...(guideline.productionDefaults?.openartProjectId
			? { openartProjectId: guideline.productionDefaults.openartProjectId }
			: {}),
		...(voice?.provider || voice?.model
			? {
					voice: {
						provider: voice.provider,
						model: voice.model,
						...(voice.voiceId ? { voiceId: voice.voiceId } : {}),
					},
				}
			: {}),
	};
}
