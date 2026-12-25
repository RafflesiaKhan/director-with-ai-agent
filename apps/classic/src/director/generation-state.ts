import {
	journalStorage,
	type JournalStorage,
} from "@/services/storage/local-workspace";
import { z } from "zod";
import {
	speechPerformanceSchema,
	voiceProviderSchema,
	wordTimingsSchema,
} from "@/production/contract";

export const generationChanged = "opencut-generation-changed";
export const imageJobSchema = z.object({
	quoteId: z.string(),
	attempted: z.boolean(),
	historyId: z.string().optional(),
	status: z.string(),
	pollAfterSeconds: z.number().optional(),
	imageUrl: z.string().optional(),
	mediaId: z.string().optional(),
	placement: z.enum(["placing", "placed"]).optional(),
});
export const voiceJobSchema = z.object({
	status: z.enum(["GENERATING", "READY", "UNCONFIRMED", "PLACING", "PLACED"]),
	text: z.string(),
	engine: z.string(),
	voice: z.string(),
	provider: voiceProviderSchema.default("voice-studio"),
	performance: speechPerformanceSchema.optional(),
	mediaId: z.string().optional(),
	seconds: z.number().positive().optional(),
	words: wordTimingsSchema.optional(),
});
export type ImageJob = z.infer<typeof imageJobSchema>;
export type VoiceJob = z.infer<typeof voiceJobSchema>;
export async function readGenerationJob<T>(
	key: string,
	schema: z.ZodType<T>,
	storage: Pick<JournalStorage, "getItem"> = journalStorage(),
): Promise<T | undefined> {
	const raw = await storage.getItem(key);
	return raw ? schema.parse(JSON.parse(raw)) : undefined;
}
export async function saveGenerationJob(
	key: string,
	value: unknown,
	storage: Pick<JournalStorage, "setItem"> = journalStorage(),
) {
	await storage.setItem(key, JSON.stringify(value));
	if (typeof window !== "undefined")
		window.dispatchEvent(new CustomEvent(generationChanged, { detail: key }));
}
export async function withGenerationLock<T>(
	projectId: string,
	work: () => Promise<T>,
): Promise<T> {
	if (!navigator.locks)
		throw new Error(
			"This browser cannot safely lock generation. Use a current desktop browser.",
		);
	try {
		return await navigator.locks.request(
			`opencut-generation:${projectId}`,
			{ ifAvailable: true },
			async (lock) => {
				if (!lock)
					throw new Error(
						"Another generation is running for this project. Stop it or wait before starting more work.",
					);
				return work();
			},
		);
	} finally {
		if (typeof window !== "undefined")
			window.dispatchEvent(new CustomEvent(generationChanged));
	}
}

export function voiceJobKey(scope: {
	projectId: string;
	classicSceneId: string;
	version: number;
	sceneId: string;
}) {
	return `opencut-voice:v1:${scope.projectId}:${scope.classicSceneId}:${scope.version}:${scope.sceneId}`;
}
