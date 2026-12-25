import type { MediaAssetData } from "@/services/storage/types";
import type { SoundEffect } from "@/sounds/types";

export type WebSound = Pick<
	SoundEffect,
	"id" | "name" | "username" | "license" | "previewUrl" | "duration"
>;

/** Freesound gives a licence as its web address. */
export function licenseName(url: string) {
	if (url.includes("publicdomain")) return "CC0";
	if (url.includes("by-nc")) return "CC BY-NC, non-commercial only";
	if (url.includes("licenses/by/")) return "CC BY";
	if (url.includes("sampling")) return "Sampling+";
	return url;
}

export function freesoundSource(sound: WebSound): MediaAssetData["source"] {
	const url = `https://freesound.org/s/${sound.id}/`;
	const license = licenseName(sound.license);
	return {
		provider: "Freesound",
		assetId: String(sound.id),
		url,
		license,
		licenseUrl: sound.license,
		creator: sound.username,
		...(license === "CC0"
			? {}
			: {
					attribution: `${sound.name} — ${sound.username}. ${license}: ${sound.license} Source: ${url}`,
				}),
	};
}

export async function fetchFreesound({ name, previewUrl }: WebSound) {
	if (!previewUrl) throw new Error("Sound file not available.");
	const response = await fetch(previewUrl, {
		signal: AbortSignal.timeout(60000),
	});
	if (!response.ok) throw new Error("Could not download this sound.");
	const title = name.replace(/\.(wav|mp3|ogg|flac|aiff?|m4a)$/i, "");
	return new File([await response.blob()], `${title}.mp3`, {
		type: "audio/mpeg",
	});
}
