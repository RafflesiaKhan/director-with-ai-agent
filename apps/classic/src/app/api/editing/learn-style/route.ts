import { z } from "zod";
import { directorModels } from "@/director/models";
import { directorSender } from "@/director/provider-server";
import {
	learnFromReference,
	ffmpegGreyFrames,
	providerJudge,
	type LearnSource,
} from "@/editing/learn-style-server";
import { runHyperframesCli } from "@/hyperframes/agent-tools";
import {
	hyperframesError as error,
	notLocalRequest,
} from "@/hyperframes/server-request";
import { linkWorkspaceRoot, runYtDlp } from "@/link-import/yt-dlp";
import { providerKey } from "@/settings/server-keys";

export const runtime = "nodejs";
const MAX_UPLOAD = 1024 * 1024 * 1024;

const fieldsSchema = z.object({
	url: z
		.string()
		.trim()
		.max(2000)
		.regex(/^https?:\/\/\S+$/)
		.optional(),
	/** The Editor's model; a judge runs only for OpenAI and Anthropic models. */
	model: z.string().max(100).optional(),
});

// Learns an edit style from a reference link or file (plan 29 · E7).
export async function POST(request: Request) {
	const refused = notLocalRequest(
		request,
		"Learning a style from a video works only in the local app.",
	);
	if (refused) return refused;
	let source: LearnSource;
	let fields: z.infer<typeof fieldsSchema>;
	if (request.headers.get("content-type")?.startsWith("multipart/form-data")) {
		const form = await request.formData().catch(() => null);
		const file = form?.get("file");
		const parsed = fieldsSchema.safeParse({
			model: form?.get("model") ?? undefined,
		});
		if (!(file instanceof File) || !parsed.success)
			return error("Send a video file.", 400);
		if (file.size > MAX_UPLOAD) return error("The file is over 1 GB.", 413);
		fields = parsed.data;
		source = {
			file: { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) },
		};
	} else {
		const parsed = fieldsSchema.safeParse(
			await request.json().catch(() => null),
		);
		if (!parsed.success || !parsed.data.url)
			return error("Send an http(s) link or a video file.", 400);
		fields = parsed.data;
		source = { url: parsed.data.url };
	}
	const model = directorModels.find((item) => item.id === fields.model);
	let judge = null;
	let judgeNote: string | undefined;
	if (
		model &&
		(model.provider === "openai" || model.provider === "anthropic")
	) {
		const key = providerKey(request, model.provider);
		if ("refused" in key && key.refused)
			judgeNote = `No ${model.provider} key, so nothing was judged from the frames.`;
		else if (key.key)
			judge = providerJudge(
				model.provider,
				model.id,
				directorSender(model.provider, key.key, true, { job: "style-judge" }),
			);
	} else
		judgeNote =
			"Judging frames needs an OpenAI or Anthropic model; the values that need it were guessed.";
	try {
		const result = await learnFromReference(source, {
			root: linkWorkspaceRoot(),
			runYtDlp,
			runCli: runHyperframesCli,
			greyFrames: ffmpegGreyFrames,
			judge,
			signal: request.signal,
		});
		return Response.json(
			{
				...result,
				judgedBy: result.judgement ? model?.label : undefined,
				...(judgeNote && !result.judgeError && { judgeError: judgeNote }),
			},
			{ headers: { "Cache-Control": "no-store" } },
		);
	} catch (cause) {
		return error(
			cause instanceof Error
				? cause.message
				: "The style could not be learned.",
			502,
		);
	}
}
