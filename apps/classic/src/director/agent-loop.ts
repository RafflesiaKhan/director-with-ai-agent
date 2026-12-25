import { editorTools, validateEditorTool } from "./editor-tool-contract";
import { z } from "zod";
import {
	directorUsageSchema,
	type DirectorProject,
	type DirectorToolCall,
} from "./contract";

const parameters = {
	type: "object",
	properties: {},
	required: [],
	additionalProperties: false,
} as const;
const description =
	"Read the current project's metadata snapshot, including active-scene clips and assets. This is the snapshot captured when the creator sent this message, not footage inspection or a live browser read.";
const itemSchema = z.object({ type: z.string() }).passthrough();
const callSchema = z.object({
	name: z.string().min(1).max(100),
	call_id: z.string().min(1).max(200),
	arguments: z.string().max(100_000),
});
const claudeCallSchema = z.object({
	name: z.string().min(1).max(100),
	id: z.string().min(1).max(200),
	input: z.unknown(),
});

export class AgentLimitError extends Error {}

export type AgentBudget = {
	requests: number;
	tools: number;
	maxRequests: number;
	maxTools: number;
};

// Provider transcripts remain request-local; task/operation summaries are journaled by the browser.
export async function runDirectorAgent({
	provider,
	payload,
	project,
	signal,
	send,
	execute,
	toolDefinitions = editorTools,
	validateTool = validateEditorTool,
	rounds,
	toolLimit,
	budget,
}: {
	provider: "openai" | "anthropic";
	payload: Record<string, unknown>;
	project: DirectorProject;
	signal: AbortSignal;
	send: (payload: Record<string, unknown>) => Promise<unknown>;
	execute?: (name: string, args: unknown) => Promise<Record<string, unknown>>;
	toolDefinitions?: { name: string; description: string; parameters: object }[];
	validateTool?: (name: string, args: unknown) => boolean;
	rounds?: number;
	toolLimit?: number;
	budget?: AgentBudget;
}) {
	const anthropic = provider === "anthropic";
	const transcript = [
		...((anthropic ? payload.messages : payload.input) as unknown[]),
	];
	const tools = execute
		? toolDefinitions.map((tool) =>
				anthropic
					? {
							name: tool.name,
							description: tool.description,
							input_schema: tool.parameters,
						}
					: { type: "function", ...tool, strict: true },
			)
		: anthropic
			? [{ name: "read_project", description, input_schema: parameters }]
			: [
					{
						type: "function",
						name: "read_project",
						description,
						parameters,
						strict: true,
					},
				];
	const toolCalls: DirectorToolCall[] = [];
	const ids = new Set<string>();
	const usage = { input_tokens: 0, output_tokens: 0 };
	let completeUsage = true;
	const maxRounds = rounds ?? (execute ? 8 : 4);
	const maxTools = toolLimit ?? (execute ? 12 : 8);
	for (let round = 0; round < maxRounds; round++) {
		signal.throwIfAborted();
		if (budget && ++budget.requests > budget.maxRequests)
			throw new AgentLimitError(
				"Director and specialist reached their shared request limit. Inspect the project before retrying.",
			);
		const raw = z.record(z.string(), z.unknown()).parse(
			await send({
				...payload,
				tools,
				...(anthropic
					? { messages: transcript }
					: { input: transcript, include: ["reasoning.encrypted_content"] }),
			}),
		);
		signal.throwIfAborted();
		if (
			raw.status === "incomplete" ||
			raw.status === "failed" ||
			raw.status === "cancelled" ||
			(anthropic &&
				raw.stop_reason &&
				!["end_turn", "tool_use"].includes(String(raw.stop_reason)))
		) {
			throw new Error("The provider did not complete the Director turn.");
		}
		const measured = directorUsageSchema.safeParse(raw.usage);
		if (measured.success) {
			usage.input_tokens += measured.data.input_tokens;
			usage.output_tokens += measured.data.output_tokens;
		} else completeUsage = false;
		const items = z
			.array(itemSchema)
			.max(100)
			.parse(anthropic ? raw.content : raw.output);
		const calls = items.filter(
			(item) => item.type === (anthropic ? "tool_use" : "function_call"),
		);
		if (!calls.length) {
			if (anthropic && raw.stop_reason === "tool_use")
				throw new Error("Missing tool calls.");
			return {
				result: raw,
				usage: completeUsage ? usage : undefined,
				toolCalls,
			};
		}
		if (round === maxRounds - 1 || toolCalls.length + calls.length > maxTools) {
			throw new AgentLimitError(
				execute
					? "Director reached its tool limit. Inspect the timeline before retrying; an edit may already have completed."
					: "Director reached its tool limit. No edits were made; try a narrower request.",
			);
		}
		if (budget) {
			budget.tools += calls.length;
			if (budget.tools > budget.maxTools)
				throw new AgentLimitError(
					"Director and specialist reached their shared tool limit. Inspect the project before retrying.",
				);
		}
		// Replay every item, including opaque reasoning, without showing it in the UI.
		if (anthropic) transcript.push({ role: "assistant", content: items });
		else transcript.push(...items);
		const results = [];
		for (const item of calls) {
			signal.throwIfAborted();
			const call = anthropic
				? (() => {
						const value = claudeCallSchema.parse(item);
						return { name: value.name, id: value.id, args: value.input };
					})()
				: (() => {
						const value = callSchema.parse(item);
						let args: unknown;
						try {
							args = JSON.parse(value.arguments);
						} catch {
							args = null;
						}
						return { name: value.name, id: value.call_id, args };
					})();
			if (ids.has(call.id)) throw new Error("Duplicate tool invocation ID.");
			ids.add(call.id);
			const valid = execute
				? validateTool(call.name, call.args)
				: call.name === "read_project" &&
					z.object({}).strict().safeParse(call.args).success;
			const output: Record<string, unknown> =
				valid && execute
					? await execute(call.name, call.args)
					: valid
						? {
								source: "browser-snapshot-at-message-send",
								project,
								truncated: {
									clips: project.clipCount > project.clips.length,
									assets: project.assetCount > project.assets.length,
								},
							}
						: {
								error:
									call.name === "read_project"
										? "read_project expects an empty object."
										: execute
											? "Unknown or invalid tool for this agent scope."
											: "Unknown tool. Available tool: read_project.",
							};
			toolCalls.push({
				...(execute && call.name === "read_project"
					? { source: "live-editor" as const }
					: {}),
				id: call.id,
				name: call.name,
				status: valid && !output.error ? "completed" : "failed",
			});
			results.push(
				anthropic
					? {
							type: "tool_result",
							tool_use_id: call.id,
							content: JSON.stringify(output),
							is_error: !valid || Boolean(output.error),
						}
					: {
							type: "function_call_output",
							call_id: call.id,
							output: JSON.stringify(output),
						},
			);
		}
		if (anthropic) transcript.push({ role: "user", content: results });
		else transcript.push(...results);
	}
	throw new AgentLimitError("Director reached its turn limit.");
}
