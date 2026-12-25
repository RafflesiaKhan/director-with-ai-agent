import type { StickerItem, StickerSearchResult } from "@/stickers/types";
import { listEditorCapabilities } from "./capabilities";
import { editorToolSchemas, type EditorTarget } from "./editor-tool-contract";

type AddInput = ReturnType<typeof editorToolSchemas.add_sticker.parse>;
export function createStickerAdapter<T>(host: {
	target: () => EditorTarget;
	search: (
		query: string,
		category: "all" | "flags" | "shapes",
	) => Promise<StickerSearchResult>;
	build: (item: StickerItem, input: AddInput) => Promise<T>;
	insert: (element: T, item: StickerItem) => unknown;
}) {
	const results = new Map<string, StickerItem>();
	return async (
		name: string,
		args: unknown,
		expected: EditorTarget,
		signal?: AbortSignal,
	) => {
		const check = () => {
			signal?.throwIfAborted();
			if (JSON.stringify(host.target()) !== JSON.stringify(expected))
				throw new Error(
					"The project or timeline changed while preparing the sticker. No sticker was inserted.",
				);
		};
		check();
		if (name === "list_capabilities") return listEditorCapabilities();
		if (name === "search_stickers") {
			const input = editorToolSchemas.search_stickers.parse(args),
				found = await host.search(input.query, input.category);
			check();
			for (const item of found.items) results.set(item.id, item);
			return {
				query: input.query,
				category: input.category,
				items: found.items
					.slice(0, 24)
					.map(({ id, name, provider }) => ({ stickerId: id, name, provider })),
				total: found.total,
				hasMore: found.hasMore,
				note: "Only returned IDs can be inserted. An empty result means no matching sticker was returned by the providers.",
			};
		}
		if (name !== "add_sticker")
			throw new Error("This extension adapter is unavailable.");
		const input = editorToolSchemas.add_sticker.parse(args),
			item = results.get(input.stickerId);
		if (!item)
			throw new Error(
				"Search the sticker library first and choose an ID from its actual results.",
			);
		let timer: ReturnType<typeof setTimeout> | undefined;
		let onAbort: () => void = () => {};
		const wait = new Promise<never>((_, reject) => {
			timer = setTimeout(
				() =>
					reject(
						new Error("Sticker preparation timed out. Nothing was inserted."),
					),
				15_000,
			);
			onAbort = () =>
				reject(signal?.reason ?? new Error("Sticker task cancelled."));
			signal?.addEventListener("abort", onAbort, { once: true });
		});
		try {
			const element = await Promise.race([host.build(item, input), wait]);
			check();
			return host.insert(element, item);
		} finally {
			clearTimeout(timer);
			signal?.removeEventListener("abort", onAbort);
		}
	};
}
