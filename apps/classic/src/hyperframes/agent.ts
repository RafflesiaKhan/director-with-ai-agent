import { type DirectorProvider, directorProviders } from "@/director/models";
import { recordUsage } from "@/usage/ledger";
import { replyTokens } from "@/usage/usage";

export type AgentProvider = DirectorProvider;

export type AgentEvent =
	| { type: "tool"; name: string; detail: string; ok: boolean }
	| { type: "text"; text: string }
	| {
			type: "usage";
			input: number;
			output: number;
			cacheRead: number;
			cacheWrite: number;
	  };

interface ToolDefinition {
	name: string;
	description: string;
	parameters: unknown;
}

interface ToolCall {
	id: string;
	name: string;
	args: unknown;
}

const REQUEST_TIMEOUT = 600_000;
const MAX_OUTPUT_TOKENS = 64_000;
// Waits before retrying a "too many requests" or "overloaded" reply. A
// Retry-After header, when sent, replaces the wait (up to 2 minutes).
const RETRY_WAITS = [10_000, 30_000, 60_000];
// Said once to a model whose reply hit the output limit and was dropped.
const CUT_OFF_NOTE =
	"Your previous reply hit the output limit and was cut off, so nothing in it was saved or run. Write less per reply: one file per write_file call, under about 400 lines each, and build repeated shapes with a short script loop instead of writing them out one by one.";

// The provider's own error message, short enough for one line in the tab.
function providerMessage(body: string) {
	try {
		const parsed = JSON.parse(body) as {
			error?: { message?: unknown } | string;
			message?: unknown;
		};
		const message =
			typeof parsed.error === "string"
				? parsed.error
				: (parsed.error?.message ?? parsed.message);
		if (typeof message === "string" && message.trim())
			return message.trim().slice(0, 200);
	} catch {
		// Not JSON: fall back to the raw text.
	}
	return body.trim().slice(0, 200);
}

function retryWait(response: Response, attempt: number) {
	const seconds = Number(response.headers.get("retry-after"));
	return Number.isFinite(seconds) && seconds > 0
		? Math.min(seconds * 1000, 120_000)
		: RETRY_WAITS[attempt];
}

function sleep(ms: number, signal: AbortSignal) {
	return new Promise<void>((resolve, reject) => {
		signal.throwIfAborted();
		const timer = setTimeout(resolve, ms);
		signal.addEventListener(
			"abort",
			() => {
				clearTimeout(timer);
				reject(signal.reason);
			},
			{ once: true },
		);
	});
}

function parseArgs(value: unknown) {
	if (typeof value !== "string") return value;
	try {
		return JSON.parse(value);
	} catch {
		return null;
	}
}

// One continuing model/tool loop: the model asks for tools, we run them and
// return the results, until it answers without asking for another.
export async function runAgent({
	provider,
	model,
	effort,
	key,
	system,
	prompt,
	tools,
	runTool,
	signal,
	onEvent,
	maxRequests = 40,
	fetchImpl = fetch,
	wait = sleep,
}: {
	provider: AgentProvider;
	model: string;
	effort?: string;
	key: string;
	system: string;
	prompt: string;
	tools: ToolDefinition[];
	runTool: (name: string, args: unknown) => Promise<string>;
	signal: AbortSignal;
	onEvent: (event: AgentEvent) => void;
	maxRequests?: number;
	fetchImpl?: typeof fetch;
	wait?: (ms: number, signal: AbortSignal) => Promise<void>;
}) {
	// DeepSeek and Kimi answer in the Anthropic Messages format at their own addresses.
	const deepseek = provider === "deepseek";
	const kimi = provider === "kimi";
	const anthropic = provider === "anthropic" || deepseek || kimi;
	const { label } = directorProviders[provider];
	const url = deepseek
		? "https://api.deepseek.com/anthropic/v1/messages"
		: kimi
			? "https://api.moonshot.ai/anthropic/v1/messages"
			: anthropic
				? "https://api.anthropic.com/v1/messages"
				: provider === "xai"
					? "https://api.x.ai/v1/responses"
					: "https://api.openai.com/v1/responses";
	const headers: Record<string, string> = {
		"Content-Type": "application/json",
		// Kimi documents only Bearer authentication.
		...(anthropic && !kimi
			? { "x-api-key": key, "anthropic-version": "2023-06-01" }
			: { Authorization: `Bearer ${key}` }),
	};
	// The provider's own transcript shape; every reply is replayed unchanged,
	// including opaque reasoning items.
	const transcript: unknown[] = [{ role: "user", content: prompt }];
	const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
	let cutOff = false;

	for (let request = 1; request <= maxRequests; request++) {
		const body = anthropic
			? {
					model,
					system,
					messages: transcript,
					max_tokens: MAX_OUTPUT_TOKENS,
					// DeepSeek caches on its own and does not document this field.
					...(deepseek ? {} : { cache_control: { type: "ephemeral" } }),
					tools: tools.map(({ name, description, parameters }) => ({
						name,
						description,
						input_schema: parameters,
					})),
					...(effort ? { output_config: { effort } } : {}),
				}
			: {
					model,
					store: false,
					instructions: system,
					input: transcript,
					max_output_tokens: MAX_OUTPUT_TOKENS,
					include: ["reasoning.encrypted_content"],
					tools: tools.map((tool) => ({
						type: "function",
						...tool,
						strict: true,
					})),
					...(effort ? { reasoning: { effort } } : {}),
				};

		let response: Response;
		for (let attempt = 0; ; attempt++) {
			response = await fetchImpl(url, {
				method: "POST",
				headers,
				redirect: "error",
				signal: AbortSignal.any([signal, AbortSignal.timeout(REQUEST_TIMEOUT)]),
				body: JSON.stringify(body),
			});
			if (response.ok) break;
			const detail = providerMessage(await response.text().catch(() => ""));
			// 429 is "too many requests" (or no balance left); 529 and 503 are
			// "overloaded". An empty balance will not recover by waiting.
			const busy =
				[429, 503, 529].includes(response.status) &&
				!/quota|balance|insufficient|billing|credit/i.test(detail);
			if (busy && attempt < RETRY_WAITS.length) {
				const ms = retryWait(response, attempt);
				onEvent({
					type: "tool",
					name: "provider_wait",
					detail: `${label}, waiting ${Math.round(ms / 1000)} s`,
					ok: true,
				});
				await wait(ms, signal);
				continue;
			}
			throw new Error(
				response.status === 401 || response.status === 403
					? `${label} rejected the key or model access. Check Classic’s local settings.`
					: response.status === 429
						? `${label} reached its rate or quota limit${busy ? " after 3 retries" : ""}: ${detail || "no reason given"}. Check your provider account or retry shortly.`
						: `${label} could not continue (HTTP ${response.status}). ${detail}`,
			);
		}
		const result = await response.json();
		const tokens = replyTokens(result);
		if (tokens) {
			await recordUsage({ provider, model, job: "hyperframes", units: tokens });
			usage.input += tokens.input;
			usage.output += tokens.output;
			usage.cacheRead += tokens.cacheRead ?? 0;
			usage.cacheWrite += tokens.cacheWrite ?? 0;
		}
		onEvent({ type: "usage", ...usage });

		const items: Record<string, unknown>[] = anthropic
			? result.content
			: result.output;
		if (!Array.isArray(items))
			throw new Error(`${label} returned an unreadable reply.`);
		const truncated = anthropic
			? result.stop_reason === "max_tokens"
			: result.incomplete_details?.reason === "max_output_tokens";
		if (truncated) {
			if (cutOff)
				throw new Error(
					`${label} ran out of room in one reply again. Ask for a shorter or simpler video.`,
				);
			// Drop the cut-off reply (its last tool call is incomplete) and ask once
			// for smaller pieces. Anthropic wants the note in the last user turn.
			cutOff = true;
			onEvent({
				type: "tool",
				name: "reply_cut_off",
				detail: "asking for smaller files",
				ok: false,
			});
			const last = transcript.at(-1) as { role?: string; content?: unknown };
			if (anthropic && last?.role === "user")
				last.content = [
					...(typeof last.content === "string"
						? [{ type: "text", text: last.content }]
						: (last.content as unknown[])),
					{ type: "text", text: CUT_OFF_NOTE },
				];
			else transcript.push({ role: "user", content: CUT_OFF_NOTE });
			continue;
		}
		if (anthropic) {
			if (!["end_turn", "tool_use"].includes(result.stop_reason))
				throw new Error(`${label} stopped early (${result.stop_reason}).`);
			transcript.push({ role: "assistant", content: items });
		} else {
			if (result.status !== "completed")
				throw new Error(
					`${label} stopped early (${result.incomplete_details?.reason ?? result.status}).`,
				);
			transcript.push(...items);
		}

		const text = (
			anthropic
				? items.filter(({ type }) => type === "text")
				: items
						.filter(({ type }) => type === "message")
						.flatMap(({ content }) => (Array.isArray(content) ? content : []))
						.filter(({ type }) => type === "output_text")
		)
			.map(({ text }) => (typeof text === "string" ? text : ""))
			.join("")
			.trim();
		if (text) onEvent({ type: "text", text });

		const calls: ToolCall[] = items
			.filter(({ type }) => type === (anthropic ? "tool_use" : "function_call"))
			.map((item) => ({
				id: String(anthropic ? item.id : item.call_id),
				name: String(item.name),
				args: anthropic ? item.input : parseArgs(item.arguments),
			}));
		if (!calls.length) return { text, usage, requests: request };

		const results: unknown[] = [];
		for (const call of calls) {
			signal.throwIfAborted();
			const output = await runTool(call.name, call.args);
			const { path, id } = (call.args ?? {}) as {
				path?: unknown;
				id?: unknown;
			};
			onEvent({
				type: "tool",
				name: call.name,
				detail:
					typeof path === "string" ? path : typeof id === "string" ? id : "",
				ok: !output.startsWith("Error:"),
			});
			results.push(
				anthropic
					? { type: "tool_result", tool_use_id: call.id, content: output }
					: { type: "function_call_output", call_id: call.id, output },
			);
		}
		// Anthropic expects every result of one reply in a single user message.
		if (anthropic) transcript.push({ role: "user", content: results });
		else transcript.push(...results);
	}
	throw new Error(
		`Stopped after ${maxRequests} steps without finishing. The files written so far are kept.`,
	);
}
