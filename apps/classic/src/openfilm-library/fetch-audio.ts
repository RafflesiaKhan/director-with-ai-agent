import { libraryFileUrl } from "./catalogue";
import type { LibraryAudio } from "./types";

/** The sound or song as a file for the project, through our own server. */
export async function fetchLibraryAudio(
	item: LibraryAudio,
	signal: AbortSignal = AbortSignal.timeout(60_000),
): Promise<File> {
	const response = await fetch(libraryFileUrl(item.sha256), { signal });
	if (!response.ok) {
		const body = await response.json().catch(() => null);
		throw new Error(body?.error ?? "Could not download this from the library.");
	}
	const blob = await response.blob();
	return new File([blob], `${item.name}.${item.extension}`, {
		type: blob.type,
	});
}
