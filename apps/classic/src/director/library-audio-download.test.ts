import { afterEach, expect, test } from "bun:test";
import { searchSfxKit } from "@/sfx-kit/catalogue";
import { downloadLibraryAudio } from "./library-audio-download";

const realFetch = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = realFetch;
});
const sound = searchSfxKit("", "")[0];

test("names the file after the sound with its extension", async () => {
	globalThis.fetch = (async () =>
		new Response(new Uint8Array([1, 2, 3]), {
			headers: { "content-type": "application/octet-stream" },
		})) as unknown as typeof fetch;
	const file = await downloadLibraryAudio(sound);
	expect(file.name).toBe(
		`${sound.name.replace(/[/\\:*?"<>|]/g, "_").slice(0, 120)}.wav`,
	);
	expect(file.type).toBe("audio/wav");
});

test("refuses audio over 50 MB", async () => {
	globalThis.fetch = (async () =>
		new Response(new Uint8Array([1]), {
			headers: { "content-length": String(51 * 1024 * 1024) },
		})) as unknown as typeof fetch;
	await expect(downloadLibraryAudio(sound)).rejects.toThrow(
		"The selected audio is larger than 50 MB.",
	);
});
