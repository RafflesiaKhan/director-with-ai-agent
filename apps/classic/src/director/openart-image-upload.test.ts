import { expect, mock, test } from "bun:test";
import { uploadOpenArtImage } from "./openart-image-upload";

const input = {
	action: "image_upload",
	filename: "alexander-sheet.png",
	contentType: "image/png",
	data: Buffer.from("png-bytes").toString("base64"),
};
const reference = {
	id: "upload-1",
	type: "image" as const,
	url: "https://cdn.openart.ai/uploads/alexander-sheet.png",
	label: "alexander-sheet.png",
};

function fixture(signURL = "https://uploads.openart.ai/put/abc") {
	const call = mock(async (name: string, _args: Record<string, unknown>) =>
		name === "openart_upload_sign"
			? {
					signURL,
					accessURL: "https://cdn.openart.ai/uploads/alexander-sheet.png",
					uploadId: "upload-1",
				}
			: { visualReference: { ...reference, metadata: { width: 1024 } } },
	);
	const put = mock(async (_url: string, _init: RequestInit) => new Response());
	return { call, put };
}

test("signs, sends the exact bytes, confirms and returns a clean reference", async () => {
	const { call, put } = fixture();
	expect(await uploadOpenArtImage(input, call, put)).toEqual({ reference });
	expect(call.mock.calls[0]).toEqual([
		"openart_upload_sign",
		{
			mediaType: "image",
			purpose: "create-image",
			size: 9,
			contentType: "image/png",
			filename: "alexander-sheet.png",
			label: "alexander-sheet.png",
		},
	]);
	const [url, init] = put.mock.calls[0];
	expect(url).toBe("https://uploads.openart.ai/put/abc");
	expect(init.method).toBe("PUT");
	expect(new TextDecoder().decode(init.body as Uint8Array)).toBe("png-bytes");
	expect(call.mock.calls[1][0]).toBe("openart_upload_metadata_get");
});

test("rejects unsupported files, insecure upload addresses and refused uploads", async () => {
	const { call, put } = fixture();
	await expect(
		uploadOpenArtImage({ ...input, contentType: "image/gif" }, call, put),
	).rejects.toThrow();
	const insecure = fixture("http://uploads.openart.ai/put/abc");
	await expect(
		uploadOpenArtImage(input, insecure.call, insecure.put),
	).rejects.toThrow("unexpected upload address");
	expect(insecure.put).not.toHaveBeenCalled();
	const refused = fixture();
	refused.put.mockImplementation(
		async () => new Response(null, { status: 403 }),
	);
	await expect(
		uploadOpenArtImage(input, refused.call, refused.put),
	).rejects.toThrow("did not accept the upload (403)");
	expect(
		refused.call.mock.calls.some(
			([name]) => name === "openart_upload_metadata_get",
		),
	).toBe(false);
});

test("uploads go into the guideline's OpenArt project when one is chosen", async () => {
	const { call, put } = fixture();
	await uploadOpenArtImage({ ...input, projectId: "p1" }, call, put);
	expect(call.mock.calls[0][1]).toMatchObject({ projectId: "p1" });
});
