import type { MediaAsset } from "@/media/types";
import { musicFileUrl, type MusicItem } from "@/music/types";
import { sfxAudioUrl, sfxKitSource, type SfxSound } from "@/sfx-kit/catalogue";

export async function downloadLibraryAudio(
	item: SfxSound | MusicItem,
	signal?: AbortSignal,
): Promise<File> {
	const url = "provider" in item ? musicFileUrl(item) : sfxAudioUrl(item);
	const downloadSignal = AbortSignal.any([
		AbortSignal.timeout(60_000),
		...(signal ? [signal] : []),
	]);
	const response = await fetch(url, {
		signal: downloadSignal,
		cache: "no-store",
	});
	if (!response.ok) throw new Error("Could not download the selected audio.");
	const maxBytes = 50 * 1024 * 1024;
	const contentLength = Number(response.headers.get("content-length"));
	if (Number.isFinite(contentLength) && contentLength > maxBytes)
		throw new Error("The selected audio is larger than 50 MB.");
	const bytes = await response.arrayBuffer();
	if (bytes.byteLength > maxBytes)
		throw new Error("The selected audio is larger than 50 MB.");
	signal?.throwIfAborted();
	const blob = new Blob([bytes], {
		type: response.headers.get("content-type")?.split(";")[0] ?? "",
	});
	const name = "provider" in item ? item.title : item.name;
	const type =
		blob.type === "application/octet-stream" || !blob.type
			? "audio/wav"
			: blob.type === "application/ogg"
				? "audio/ogg"
				: blob.type;
	const extension =
		type.includes("mpeg") || type.includes("mp3")
			? "mp3"
			: type.includes("wav")
				? "wav"
				: type.includes("flac")
					? "flac"
					: type.includes("mp4")
						? "m4a"
						: "ogg";
	return new File(
		[blob],
		`${name.replace(/[/\\:*?"<>|]/g, "_").slice(0, 120)}.${extension}`,
		{ type },
	);
}

export function libraryAudioSource(
	item: SfxSound | MusicItem,
	provider: NonNullable<MusicItem["provider"]> | "sfx-kit",
): MediaAsset["source"] {
	return "provider" in item
		? {
				provider: provider === "openverse" ? "Openverse" : "Wikimedia Commons",
				assetId: item.id,
				url: item.url,
				license: item.license,
				licenseUrl: item.licenseUrl,
				creator: item.creator,
				attribution: item.attribution,
			}
		: {
				provider: "sfx-kit",
				assetId: item.id,
				url: sfxAudioUrl(item),
				license: "SFX Kit catalogue; verify project use",
				licenseUrl: sfxKitSource,
				attribution: `${item.name} — ${sfxKitSource}`,
			};
}
