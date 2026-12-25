import { afterAll, expect, mock, test } from "bun:test";

const uploads: string[] = [];
mock.module("opencut-wasm", () => ({
	TICKS_PER_SECOND: () => 1000,
	mediaTimeFromSeconds: ({ seconds }: { seconds: number }) =>
		Math.round(seconds * 1000),
	mediaTimeToSeconds: ({ time }: { time: number }) => time / 1000,
	lastFrameTime: () => 0,
	parseTimecode: () => 0,
	roundToFrame: () => 0,
	snappedSeekTime: () => 0,
	getCompositorCanvas: () => null,
	getLastFrameProfile: () => [],
	initCompositor: () => {},
	releaseTexture: () => {},
	renderFrame: () => {},
	resizeCompositor: () => {},
	uploadTexture: ({ id }: { id: string }) => uploads.push(id),
}));
class Canvas {}
const previous = Object.getOwnPropertyDescriptor(globalThis, "OffscreenCanvas");
Object.defineProperty(globalThis, "OffscreenCanvas", {
	configurable: true,
	value: Canvas,
});
afterAll(() => {
	if (previous) Object.defineProperty(globalThis, "OffscreenCanvas", previous);
	else Reflect.deleteProperty(globalThis, "OffscreenCanvas");
});
const { wasmCompositor } = await import("../compositor/wasm-compositor");

test("a reused video canvas is uploaded again when it holds another frame", () => {
	// The video decoder draws every third frame into the same canvas.
	const source = new Canvas() as unknown as CanvasImageSource;
	const show = (revision?: number) =>
		wasmCompositor.syncTextures([
			{ kind: "external", id: "clip", source, revision, width: 4, height: 4 },
		]);
	show(0);
	show(0);
	expect(uploads).toHaveLength(1);
	show(0.1);
	expect(uploads).toHaveLength(2);
});
