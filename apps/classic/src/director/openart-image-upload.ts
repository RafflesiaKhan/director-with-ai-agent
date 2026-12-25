import { z } from "zod";
import { imageReferenceSchema } from "@/production/series";
import { openArtProjectId } from "./openart-image-jobs";

const maxBytes = 10 * 1024 * 1024;

export const imageUploadSchema = z
	.object({
		action: z.literal("image_upload"),
		filename: z.string().trim().min(1).max(200),
		contentType: z.enum(["image/png", "image/jpeg", "image/webp"]),
		// Base64 of at most 10 MB.
		data: z
			.string()
			.min(1)
			.max(Math.ceil(maxBytes / 3) * 4),
		projectId: openArtProjectId.optional(),
	})
	.strict();

type Call = (name: string, args: Record<string, unknown>) => Promise<unknown>;
type Put = (url: string, init: RequestInit) => Promise<Response>;

/** Uploads one image to the creator's OpenArt library and returns its confirmed reference. */
export async function uploadOpenArtImage(raw: unknown, call: Call, put: Put) {
	const input = imageUploadSchema.parse(raw);
	const bytes = Uint8Array.from(Buffer.from(input.data, "base64"));
	if (!bytes.length || bytes.length > maxBytes)
		throw new Error("Images must be smaller than 10 MB.");
	const signed = z
		.object({
			signURL: z.string().url(),
			accessURL: z.string().url(),
			uploadId: z.string().min(1),
		})
		.passthrough()
		.parse(
			await call("openart_upload_sign", {
				mediaType: "image",
				purpose: "create-image",
				size: bytes.length,
				contentType: input.contentType,
				filename: input.filename,
				label: input.filename,
				...(input.projectId ? { projectId: input.projectId } : {}),
			}),
		);
	const target = new URL(signed.signURL);
	if (target.protocol !== "https:" || target.username || target.password)
		throw new Error("OpenArt returned an unexpected upload address.");
	const response = await put(target.href, {
		method: "PUT",
		body: bytes,
		headers: { "Content-Type": input.contentType },
		redirect: "error",
		signal: AbortSignal.timeout(60_000),
	});
	if (!response.ok)
		throw new Error(`OpenArt did not accept the upload (${response.status}).`);
	const { visualReference } = z
		.object({ visualReference: imageReferenceSchema.passthrough() })
		.passthrough()
		.parse(
			await call("openart_upload_metadata_get", {
				mediaUrl: signed.accessURL,
				mediaType: "image",
				uploadId: signed.uploadId,
				label: input.filename,
			}),
		);
	const { id, type, url, label } = visualReference;
	return { reference: { id, type, url, label } };
}
