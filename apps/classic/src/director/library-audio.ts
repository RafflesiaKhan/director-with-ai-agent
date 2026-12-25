import { editorToolSchemas, type EditorTarget } from "./editor-tool-contract";
import { searchSfxKit, sfxAudioUrl, type SfxSound } from "@/sfx-kit/catalogue";
import { musicFileUrl, type MusicItem } from "@/music/types";

type AudioItem = SfxSound | MusicItem;

export function createLibraryAudioAdapter(host: {
	target: () => EditorTarget;
	add: (
		item: AudioItem,
		source: NonNullable<MusicItem["provider"]> | "sfx-kit",
		startSeconds: number,
		expected: EditorTarget,
		signal?: AbortSignal,
	) => Promise<unknown>;
}) {
	const discovered = new Map<string, { item: AudioItem; target: string }>();
	/** What search_sfx and search_music found since the last `beginTurn()`. */
	let turn = new Map<string, AudioItem>();
	const check = (expected: EditorTarget) => {
		if (JSON.stringify(host.target()) !== JSON.stringify(expected))
			throw new Error(
				"The project or timeline changed. Search again before adding audio.",
			);
	};
	const run = async (
		name: string,
		args: unknown,
		expected: EditorTarget,
		signal?: AbortSignal,
	) => {
		signal?.throwIfAborted();
		check(expected);
		if (name === "search_sfx") {
			const input = editorToolSchemas.search_sfx.parse(args);
			const items = searchSfxKit(input.query, input.category).slice(0, 12);
			for (const item of items) {
				discovered.set(`sfx-kit:${item.id}`, {
					item,
					target: expected.revision,
				});
				turn.set(`sfx-kit:${item.id}`, item);
			}
			return {
				items: items.map((item) => ({
					id: `sfx-kit:${item.id}`,
					sourceId: item.id,
					name: item.name,
					category: item.category,
					seconds: item.duration,
					useFor: item.useFor,
					source: "sfx-kit",
					url: sfxAudioUrl(item),
				})),
				total: searchSfxKit(input.query, input.category).length,
				note: "Bundled SFX Kit catalogue result. Preview before adding; the catalogue does not provide a separate licence record.",
			};
		}
		if (name === "search_music") {
			const input = editorToolSchemas.search_music.parse(args);
			const response = await fetch(
				`/api/music/search?${new URLSearchParams({ provider: input.provider, query: input.query, page: String(input.page) }).toString()}`,
				{ signal: signal ?? AbortSignal.timeout(20000), cache: "no-store" },
			);
			if (!response.ok)
				throw new Error(
					(await response.json().catch(() => null))?.error ??
						"Music search failed.",
				);
			const result = (await response.json()) as {
				items: MusicItem[];
				hasMore: boolean;
			};
			for (const item of result.items) {
				discovered.set(`${item.provider}:${item.id}`, {
					item,
					target: expected.revision,
				});
				turn.set(`${item.provider}:${item.id}`, item);
			}
			return {
				...result,
				items: result.items.map((item) => ({
					...item,
					id: `${item.provider}:${item.id}`,
					sourceId: item.id,
					fileUrl: musicFileUrl(item),
				})),
			};
		}
		const input = editorToolSchemas.add_library_audio.parse(args);
		const known =
			discovered.get(input.audioId) ??
			discovered.get(
				input.audioId.includes(":")
					? input.audioId
					: `sfx-kit:${input.audioId}`,
			);
		if (!known || known.target !== expected.revision)
			throw new Error(
				"Search audio again and choose an unchanged result from its actual results.",
			);
		check(expected);
		return host.add(
			known.item,
			input.audioId.startsWith("sfx-kit:")
				? "sfx-kit"
				: (known.item as MusicItem).provider,
			input.startSeconds,
			expected,
			signal,
		);
	};
	return Object.assign(run, {
		beginTurn: () => {
			turn = new Map();
		},
		findDiscovered: (id: string): AudioItem | undefined => turn.get(id),
	});
}
