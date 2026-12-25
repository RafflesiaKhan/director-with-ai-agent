import { expect, test } from "bun:test";
import {
	batchSchema,
	batchOutputKind,
	restoreGenerationBatch,
	reviewedImageQuote,
	runGenerationBatch,
	type GenerationBatch,
} from "./batch-runner";
import {
	readGenerationJob,
	saveGenerationJob,
	voiceJobSchema,
} from "./generation-state";
function fixture(count = 20): GenerationBatch {
	return batchSchema.parse({
		id: crypto.randomUUID(),
		projectId: "project",
		classicSceneId: "timeline",
		version: 2,
		status: "review",
		createdAt: 0,
		items: Array.from({ length: count }, (_, i) => ({
			plan: {
				id: `scene-${i}:${i % 2 ? "voice" : "image"}`,
				sceneId: `scene-${i}`,
				name: `Scene ${i}`,
				kind: i % 2 ? "voice" : "image",
				provider: i % 2 ? "voice-studio" : "OpenArt",
				mode: "generate",
				key: `job-${i}`,
				fingerprint: `source-${i}`,
				credits: i % 2 ? 0 : 40,
			},
			status: "queued",
			message: "",
		})),
	});
}
test("twenty scenes with forty image/voice outputs run sequentially once and save progress before provider work", async () => {
	const batch = fixture(40);
	batch.items.forEach((item, i) => {
		item.plan.sceneId = `scene-${Math.floor(i / 2)}`;
	});
	let active = 0,
		maxActive = 0;
	const seen: string[] = [],
		saved: GenerationBatch[] = [];
	const result = await runGenerationBatch(
		batch,
		{
			save: (b) => {
				saved.push(b);
			},
			assertCurrent: () => {},
			execute: async (plan, progress) => {
				expect(
					saved.at(-1)?.items.find((item) => item.plan.id === plan.id)?.status,
				).toBe("running");
				active++;
				maxActive = Math.max(active, maxActive);
				seen.push(plan.id);
				await progress("Generating");
				await Promise.resolve();
				active--;
			},
		},
		new AbortController().signal,
	);
	expect(maxActive).toBe(1);
	expect(new Set(seen).size).toBe(40);
	expect(result.items.every((item) => item.status === "done")).toBe(true);
	expect(batch.status).toBe("review");
});
test("existing/completed outputs are preserved and individual failure does not repeat successful work", async () => {
	const batch = fixture(4);
	batch.items[0].plan.mode = "skip";
	batch.items[1].status = "done";
	const calls: string[] = [];
	const result = await runGenerationBatch(
		batch,
		{
			save: () => {},
			assertCurrent: () => {},
			execute: async (plan) => {
				calls.push(plan.id);
				if (plan.sceneId === "scene-2")
					throw new Error("Voice needs timing review");
			},
		},
		new AbortController().signal,
	);
	expect(calls).toEqual([batch.items[2].plan.id, batch.items[3].plan.id]);
	expect(result.items.map((item) => item.status)).toEqual([
		"skipped",
		"done",
		"failed",
		"done",
	]);
	expect(result.items[2].message).toContain("timing review");
});
test("Stop prevents later submissions and retains the interrupted result for explicit review", async () => {
	const controller = new AbortController(),
		calls: string[] = [];
	const result = await runGenerationBatch(
		fixture(3),
		{
			save: () => {},
			assertCurrent: () => {},
			execute: async (plan) => {
				calls.push(plan.id);
				controller.abort();
				throw new Error(
					"Submission may still be running; inspect provider history",
				);
			},
		},
		controller.signal,
	);
	expect(calls).toHaveLength(1);
	expect(result.status).toBe("stopped");
	expect(result.items[0].status).toBe("failed");
	expect(result.items[1].status).toBe("queued");
});
test("reopening a running batch does not execute anything and rejects cross-project history", () => {
	const batch = fixture(2);
	batch.status = "running";
	batch.items[0].status = "running";
	const restored = restoreGenerationBatch(JSON.stringify(batch), {
		projectId: "project",
		classicSceneId: "timeline",
		version: 2,
	});
	expect(restored.status).toBe("stopped");
	expect(restored.items[0].status).toBe("running");
	expect(() =>
		restoreGenerationBatch(JSON.stringify(batch), {
			projectId: "other",
			classicSceneId: "timeline",
			version: 2,
		}),
	).toThrow("different project");
});
test("editor changes and storage failure prevent provider work", async () => {
	let calls = 0;
	const host = {
		save: () => {},
		assertCurrent: () => {
			throw new Error("Changed");
		},
		execute: async () => {
			calls++;
		},
	};
	expect(
		(await runGenerationBatch(fixture(2), host, new AbortController().signal))
			.status,
	).toBe("stopped");
	expect(calls).toBe(0);
	await expect(
		runGenerationBatch(
			fixture(2),
			{
				...host,
				save: () => {
					throw new Error("storage full");
				},
			},
			new AbortController().signal,
		),
	).rejects.toThrow("storage full");
	expect(calls).toBe(0);
});
test("generation records survive reload without converting uncertainty into another request", async () => {
	const records = new Map<string, string>();
	const storage = {
		getItem: (key: string) => records.get(key) ?? null,
		setItem: (key: string, value: string) => {
			records.set(key, value);
		},
	};
	await saveGenerationJob(
		"voice",
		{
			status: "UNCONFIRMED",
			text: "Hello",
			engine: "omnivoice",
			voice: "default",
		},
		storage,
	);
	expect(
		await readGenerationJob("voice", voiceJobSchema, storage),
	).toMatchObject({
		status: "UNCONFIRMED",
		provider: "voice-studio",
	});
	records.set("voice", "bad");
	await expect(
		readGenerationJob("voice", voiceJobSchema, storage),
	).rejects.toThrow();
});

test("refreshed image quotes cannot increase the reviewed charge or change source", () => {
	const prior = fixture(1).items[0].plan;
	expect(reviewedImageQuote(prior, { ...prior, credits: 35 })).toMatchObject({
		credits: 35,
	});
	expect(() => reviewedImageQuote(prior, { ...prior, credits: 41 })).toThrow(
		"price increased",
	);
	expect(() =>
		reviewedImageQuote(prior, { ...prior, fingerprint: "changed" }),
	).toThrow("source changed");
});

test("reopened voice-only batches retain their output kind and saved voice defaults", () => {
	const batch = fixture(1);
	batch.items[0].plan.kind = "voice";
	expect(batchOutputKind(batch)).toBe("voice");
	batch.settings = {
		kind: "voice",
		provider: "gemini",
		engine: "",
		voice: "",
		model: "gemini-3.8-flash-tts",
		actor: "Kore",
		style: "Warm",
		scope: "selected",
		selected: ["scene-0"],
	};
	const restored = restoreGenerationBatch(JSON.stringify(batch), {
		projectId: "project",
		classicSceneId: "timeline",
		version: 2,
	});
	expect(restored.settings).toEqual(batch.settings);
	expect(batchOutputKind(restored)).toBe("voice");
});
