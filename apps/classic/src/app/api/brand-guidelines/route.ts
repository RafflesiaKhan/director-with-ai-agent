import {
	guardProviderRequest,
	localProviderRequest,
	providerError,
} from "@/settings/server-keys";
import { hostedUnavailable } from "@/settings/provider-keys";
import {
	guardLocalWorkspace,
	readWorkspaceJson,
	workspaceErrorStatus,
} from "../local-workspace/helpers";
import { guidelineMarkdown } from "@/brand-guidelines/markdown";
import {
	listGuidelines,
	readGuideline,
	saveGuideline,
} from "@/brand-guidelines/store";
import { guidelineInputSchema } from "@/brand-guidelines/schema";
import { seedGuidelines } from "@/brand-guidelines/seeds";

export const runtime = "nodejs";
export async function GET(request: Request) {
	const denied = guardProviderRequest(request);
	if (denied) return denied;
	const url = new URL(request.url),
		id = url.searchParams.get("id"),
		revisionValue = url.searchParams.get("revision");
	try {
		guardLocalWorkspace(request);
	} catch {
		if (!id) {
			return Response.json(
				{ ids: Object.keys(seedGuidelines) },
				{ headers: { "Cache-Control": "no-store" } },
			);
		}
		const seed = seedGuidelines[id as keyof typeof seedGuidelines];
		if (!seed || (revisionValue && Number(revisionValue) !== seed.revision))
			return Response.json({ error: "Guideline not found." }, { status: 404 });
		if (url.searchParams.get("format") === "markdown")
			return new Response(guidelineMarkdown(seed), {
				headers: {
					"Content-Type": "text/markdown; charset=utf-8",
					ETag: "seed",
				},
			});
		return Response.json(seed, {
			headers: { ETag: "seed", "Cache-Control": "no-store" },
		});
	}
	if (
		revisionValue !== null &&
		(!Number.isInteger(Number(revisionValue)) || Number(revisionValue) < 1)
	)
		return Response.json(
			{ error: "Invalid guideline revision." },
			{ status: 400 },
		);
	const revision = revisionValue === null ? undefined : Number(revisionValue);
	if (!id)
		return Response.json(
			{ ids: await listGuidelines() },
			{ headers: { "Cache-Control": "no-store" } },
		);
	const result = await readGuideline(id, revision);
	if (!result)
		return Response.json({ error: "Guideline not found." }, { status: 404 });
	if (url.searchParams.get("format") === "markdown")
		return new Response(guidelineMarkdown(result.guideline), {
			headers: {
				"Content-Type": "text/markdown; charset=utf-8",
				ETag: result.storageRevision,
			},
		});
	return Response.json(result.guideline, {
		headers: { ETag: result.storageRevision, "Cache-Control": "no-store" },
	});
}

export async function PUT(request: Request) {
	const denied = guardProviderRequest(request);
	if (denied) return denied;
	if (!localProviderRequest(request))
		return providerError(hostedUnavailable, 403);
	try {
		guardLocalWorkspace(request);
		const value = guidelineInputSchema.parse(await readWorkspaceJson(request)),
			result = await saveGuideline(
				value.id,
				value,
				request.headers.get("If-Match"),
			);
		return new Response(JSON.stringify(result.guideline), {
			status: 200,
			headers: {
				"Content-Type": "application/json",
				ETag: result.storageRevision,
			},
		});
	} catch (cause) {
		const status = workspaceErrorStatus(cause);
		return Response.json(
			{
				error:
					status === 409
						? "Workspace changed; reopen before saving."
						: "Guideline save failed.",
			},
			{ status },
		);
	}
}
