import { expect, test, mock } from "bun:test";
import { downloadOpenArtImage } from "./openart-image-download";
const result = {
	status: "COMPLETED",
	resources: [{ mediaType: "image", url: "https://cdn.openart.ai/scene.png" }],
};
function fetcher(response: Response) {
	return Object.assign(
		mock(async () => response),
		{ preconnect: fetch.preconnect },
	);
}
test("completed provider images are downloaded from the verified CDN with a bitmap content type", async () => {
	const response = await downloadOpenArtImage(
		result,
		fetcher(
			new Response(new Uint8Array([1, 2, 3]), {
				headers: { "Content-Type": "image/png" },
			}),
		),
	);
	expect(response.headers.get("Content-Type")).toBe("image/png");
	expect(response.headers.get("Cache-Control")).toBe("no-store");
	expect(new Uint8Array(await response.arrayBuffer())).toEqual(
		new Uint8Array([1, 2, 3]),
	);
});
test("non-terminal jobs, unexpected hosts and non-image responses cannot be imported", async () => {
	const remote = fetcher(
		new Response("<html>", { headers: { "Content-Type": "text/html" } }),
	);
	await expect(
		downloadOpenArtImage({ ...result, status: "PENDING" }, remote),
	).rejects.toThrow();
	await expect(
		downloadOpenArtImage(
			{
				...result,
				resources: [{ mediaType: "image", url: "https://localhost/private" }],
			},
			remote,
		),
	).rejects.toThrow("host");
	expect(remote).not.toHaveBeenCalled();
	await expect(downloadOpenArtImage(result, remote)).rejects.toThrow(
		"supported",
	);
});
test("oversized images fail before an asset is returned", async () => {
	await expect(
		downloadOpenArtImage(
			result,
			fetcher(
				new Response(new Uint8Array(20_000_001), {
					headers: { "Content-Type": "image/png" },
				}),
			),
		),
	).rejects.toThrow("20 MB");
});
