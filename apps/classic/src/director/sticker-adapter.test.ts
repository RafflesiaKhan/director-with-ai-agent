import { expect, mock, test } from "bun:test";
import { createStickerAdapter } from "./sticker-adapter";
const item = {
	id: "flags:IE",
	provider: "flags",
	name: "Ireland",
	previewUrl: "/flags/ie.svg",
	metadata: {},
};
function fixture() {
	let revision = "r1";
	const target = () => ({ projectId: "p", sceneId: "s", revision });
	const search = mock(async () => ({
		items: [item],
		total: 1,
		hasMore: false,
	}));
	const build = mock(
		async (
			_item: typeof item,
			_input: {
				stickerId: string;
				startSeconds: number | null;
				seconds: number | null;
			},
		) => ({
			stickerId: item.id,
		}),
	);
	const insert = mock(() => ({
		elementId: "clip",
		stickerId: item.id,
		start: 2,
		seconds: 4,
	}));
	const adapter = createStickerAdapter({ target, search, build, insert });
	return {
		target,
		search,
		build,
		insert,
		adapter,
		change: () => {
			revision = "changed";
		},
	};
}
const input = { stickerId: "flags:IE", startSeconds: 2, seconds: 4 };
test("only a discovered sticker can be inserted, using its real metadata", async () => {
	const f = fixture();
	await expect(f.adapter("add_sticker", input, f.target())).rejects.toThrow(
		"Search",
	);
	expect(f.insert).not.toHaveBeenCalled();
	const found = await f.adapter(
		"search_stickers",
		{ query: "Ireland", category: "flags" },
		f.target(),
	);
	expect(found).toMatchObject({
		items: [{ stickerId: "flags:IE", name: "Ireland" }],
	});
	expect(await f.adapter("add_sticker", input, f.target())).toEqual({
		elementId: "clip",
		stickerId: "flags:IE",
		start: 2,
		seconds: 4,
	});
	expect(f.build.mock.calls[0][0]).toEqual(item);
	expect(f.build.mock.calls[0][1]).toEqual(input);
});
test("manual edit during async preparation prevents insertion", async () => {
	const f = fixture();
	await f.adapter(
		"search_stickers",
		{ query: "Ireland", category: "flags" },
		f.target(),
	);
	f.build.mockImplementationOnce(async () => {
		f.change();
		return { stickerId: item.id };
	});
	await expect(f.adapter("add_sticker", input, f.target())).rejects.toThrow(
		"changed",
	);
	expect(f.insert).not.toHaveBeenCalled();
});
test("cancellation during async preparation prevents a late insertion", async () => {
	const f = fixture();
	await f.adapter(
		"search_stickers",
		{ query: "Ireland", category: "flags" },
		f.target(),
	);
	const abort = new AbortController();
	let release: (value: { stickerId: string }) => void = () => {};
	f.build.mockImplementationOnce(
		() =>
			new Promise((resolve) => {
				release = resolve;
			}),
	);
	const result = f.adapter("add_sticker", input, f.target(), abort.signal);
	abort.abort();
	await expect(result).rejects.toThrow();
	release({ stickerId: item.id });
	await Promise.resolve();
	expect(f.insert).not.toHaveBeenCalled();
});
test("failed preparation cannot add a clip", async () => {
	const f = fixture();
	await f.adapter(
		"search_stickers",
		{ query: "Ireland", category: "flags" },
		f.target(),
	);
	f.build.mockRejectedValueOnce(new Error("missing sticker"));
	await expect(f.adapter("add_sticker", input, f.target())).rejects.toThrow(
		"missing sticker",
	);
	expect(f.insert).not.toHaveBeenCalled();
});
