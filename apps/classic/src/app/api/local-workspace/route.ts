import { join } from "node:path";
import { z } from "zod";
import {
	guardLocalWorkspace,
	readWorkspaceJson,
	workspaceErrorStatus,
} from "./helpers";
import {
	FileWorkspace,
	WorkspaceError,
} from "@/services/storage/workspace-files";

export const runtime = "nodejs";
const workspace = () =>
	new FileWorkspace(
		process.env.OPENCUT_WORKSPACE_DIR ||
			join(process.cwd(), ".opencut-workspace"),
	);
async function handle(request: Request) {
	try {
		guardLocalWorkspace(request);
		const url = new URL(request.url),
			namespace = url.searchParams.get("namespace"),
			key = url.searchParams.get("key"),
			store = workspace();
		if (request.method === "GET" && url.searchParams.has("capacity"))
			return Response.json(
				{ availableBytes: await store.availableBytes() },
				{ headers: { "Cache-Control": "no-store" } },
			);
		if (!namespace)
			throw new WorkspaceError("Missing workspace collection.", 400);
		if (request.method === "GET") {
			if (key === null)
				return Response.json(
					{ keys: await store.list(namespace) },
					{ headers: { "Cache-Control": "no-store" } },
				);
			const record = await store.get(namespace, key);
			if (!record)
				return new Response(null, {
					status: 404,
					headers: { "Cache-Control": "no-store" },
				});
			if (namespace.startsWith("media-files-"))
				return await store.fileResponse(namespace, record);
			return Response.json(record.value, {
				headers: { ETag: record.revision, "Cache-Control": "no-store" },
			});
		}
		if (key === null) throw new WorkspaceError("Missing workspace key.", 400);
		const expected = request.headers.get("If-Match");
		if (request.method === "DELETE") {
			await store.remove(namespace, key, expected);
			return new Response(null, { status: 204 });
		}
		let revision: string;
		if (namespace.startsWith("media-files-")) {
			if (!request.body) throw new WorkspaceError("Missing media body.", 400);
			const file = z
				.object({
					name: z.string().min(1).max(1000),
					type: z
						.string()
						.min(1)
						.max(200)
						.regex(/^[a-zA-Z0-9.+_-]+\/[a-zA-Z0-9.+_-]+$/),
					lastModified: z.number().finite().nonnegative(),
				})
				.parse({
					name: decodeURIComponent(
						request.headers.get("X-File-Name") ?? "media",
					),
					type:
						request.headers.get("Content-Type") ?? "application/octet-stream",
					lastModified: Number(
						request.headers.get("X-Last-Modified") ?? Date.now(),
					),
				});
			revision = await store.setFile(
				namespace,
				key,
				expected,
				request.body,
				file,
			);
		} else {
			const value = await readWorkspaceJson(request);
			if (namespace === "director") z.string().max(1_000_000).parse(value);
			if (namespace === "projects")
				z.object({
					metadata: z.object({
						id: z.literal(key),
						name: z.string(),
						createdAt: z.string().datetime(),
						updatedAt: z.string().datetime(),
					}),
					scenes: z.array(
						z
							.object({ id: z.string(), tracks: z.object({}).passthrough() })
							.passthrough(),
					),
					settings: z.object({}).passthrough(),
					version: z.number().int().positive(),
				})
					.passthrough()
					.parse(value);
			revision = await store.set(namespace, key, expected, value);
		}
		return new Response(null, { status: 204, headers: { ETag: revision } });
	} catch (cause) {
		const status = workspaceErrorStatus(cause);
		return Response.json(
			{
				error:
					status === 409
						? "Workspace changed or is busy; reopen before saving."
						: "Local workspace request failed.",
			},
			{ status, headers: { "Cache-Control": "no-store" } },
		);
	}
}
export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
