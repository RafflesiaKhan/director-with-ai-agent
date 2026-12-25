import { iconSvgUrl } from "./providers/iconify";

export async function createIconFile(
	stickerId: string,
	color: string,
): Promise<File> {
	const response = await fetch(iconSvgUrl(stickerId, color), {
		signal: AbortSignal.timeout(10000),
	});
	if (!response.ok)
		throw new Error(`Could not download the icon (HTTP ${response.status}).`);
	if (!response.headers.get("content-type")?.startsWith("image/svg+xml")) {
		throw new Error("The icon service returned an unsupported image.");
	}
	const svg = await response.blob();
	if (svg.size > 1_000_000) throw new Error("The icon is too large to import.");
	// Decode as an image rather than inserting remote SVG into the document.
	const url = URL.createObjectURL(svg);
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		if (
			!image.naturalWidth ||
			!image.naturalHeight ||
			image.naturalWidth > 4096 ||
			image.naturalHeight > 4096
		) {
			throw new Error("Unsupported icon dimensions.");
		}
		const canvas = document.createElement("canvas");
		canvas.width = image.naturalWidth;
		canvas.height = image.naturalHeight;
		const context = canvas.getContext("2d");
		if (!context) throw new Error("Image conversion is unavailable.");
		context.drawImage(image, 0, 0);
		const png = await new Promise<Blob>((resolve, reject) =>
			canvas.toBlob(
				(blob) =>
					blob
						? resolve(blob)
						: reject(new Error("Could not prepare the icon.")),
				"image/png",
			),
		);
		return new File(
			[png],
			`${stickerId.replaceAll(":", "-")}-${color.slice(1)}.png`,
			{ type: "image/png" },
		);
	} finally {
		URL.revokeObjectURL(url);
	}
}
