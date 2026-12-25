import { z } from "zod";

export const specialistTaskSchema = z.object({
	id: z.string().uuid(),
	role: z.literal("story-director"),
	skillId: z.literal("story-direction"),
	skillVersion: z.union([z.literal(1), z.literal(2)]),
	status: z.enum([
		"running",
		"completed",
		"needs-input",
		"failed",
		"stopped",
		"interrupted",
	]),
	startedAt: z.number(),
	finishedAt: z.number().optional(),
	tools: z
		.array(
			z.object({
				name: z.string().max(100),
				status: z.enum(["completed", "failed"]),
			}),
		)
		.max(8)
		.default([]),
});
export type SpecialistTask = z.infer<typeof specialistTaskSchema>;
