import { afterEach, expect, test } from "bun:test";
import {
	readGifInfo,
	readGifFile,
	gifFrameIndex,
	loadGifFrame,
	clearGifSources,
	releaseGifSource,
	MAX_GIF_BYTES,
} from "../animated-gif";
function fixture(frames = 160, delay = 5) {
	const header = [
		71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255,
	];
	const frame = [
		33,
		249,
		4,
		1,
		delay,
		0,
		0,
		0,
		44,
		0,
		0,
		0,
		0,
		1,
		0,
		1,
		0,
		0,
		2,
		2,
		68,
		1,
		0,
	];
	return new Uint8Array([
		...header,
		...Array.from({ length: frames }, () => frame).flat(),
		59,
	]);
}
const bytes = fixture();
function data(value: Uint8Array = bytes) {
	return Uint8Array.from(value).buffer;
}
function file() {
	return new File([data()], "leaves.gif", { type: "image/gif" });
}
const oldDecoder = Object.getOwnPropertyDescriptor(globalThis, "ImageDecoder");
const oldCanvas = Object.getOwnPropertyDescriptor(
	globalThis,
	"OffscreenCanvas",
);
afterEach(async () => {
	clearGifSources();
	await Promise.resolve();
	if (oldDecoder) Object.defineProperty(globalThis, "ImageDecoder", oldDecoder);
	else Reflect.deleteProperty(globalThis, "ImageDecoder");
	if (oldCanvas)
		Object.defineProperty(globalThis, "OffscreenCanvas", oldCanvas);
	else Reflect.deleteProperty(globalThis, "OffscreenCanvas");
});
test("small GIF fixture retains dimensions, 160 frames and eight-second timing", () => {
	const info = readGifInfo(data());
	expect(info.width).toBe(1);
	expect(info.height).toBe(1);
	expect(info.frameEnds).toHaveLength(160);
	expect(info.duration).toBe(8);
	expect(info.frameEnds.slice(0, 3)).toEqual([50, 100, 150]);
});
test("frame selection follows timeline time, exact boundaries, looping and backwards seeks", () => {
	const ends = [50, 100, 150];
	for (const [seconds, index] of [
		[0, 0],
		[0.0496, 0],
		[0.05, 1],
		[0.1, 2],
		[0.15, 0],
		[0.2, 1],
		[0.3, 0],
		[-1, 0],
		[0.11, 2],
		[0.02, 0],
	])
		expect(gifFrameIndex(ends, seconds)).toBe(index);
	expect(() => gifFrameIndex([], 0)).toThrow();
	expect(() => gifFrameIndex(ends, Number.NaN)).toThrow();
});
test("rejects truncated, mislabeled, oversized and over-dimensioned inputs", () => {
	for (const length of [0, 5, 12, 100, bytes.length - 1])
		expect(() => readGifInfo(data(bytes.subarray(0, length)))).toThrow();
	const invalid = Uint8Array.from(bytes);
	invalid[0] = 0;
	expect(() => readGifInfo(data(invalid))).toThrow("Invalid GIF");
	const huge = Uint8Array.from(bytes);
	huge[6] = 1;
	huge[7] = 32;
	expect(() => readGifInfo(data(huge))).toThrow("dimensions");
	expect(() => readGifInfo(new ArrayBuffer(MAX_GIF_BYTES + 1))).toThrow(
		"20 MB",
	);
});
test("unsupported browsers return the still-image fallback", async () => {
	Object.defineProperty(globalThis, "ImageDecoder", {
		configurable: true,
		value: undefined,
	});
	expect(await readGifFile(file())).toBeNull();
	expect(await loadGifFrame(file(), 1)).toBeNull();
});
test("static GIFs keep the existing image path without requiring ImageDecoder", async () => {
	Object.defineProperty(globalThis, "ImageDecoder", {
		configurable: true,
		value: undefined,
	});
	const single = new Uint8Array([
		71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 44,
		0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59,
	]);
	const value = new File([single], "still.gif", { type: "image/gif" });
	expect((await readGifFile(value))?.info.frameEnds).toHaveLength(1);
	expect(await loadGifFrame(value, 0)).toBeNull();
});
test("decodes the requested frames, caches repeat frames, serializes shared-file seeks and releases resources", async () => {
	const decoded: number[] = [];
	let closed = 0;
	let released = 0;
	class Decoder {
		static async isTypeSupported() {
			return true;
		}
		tracks = { ready: Promise.resolve(), selectedTrack: { frameCount: 160 } };
		async decode({ frameIndex }: { frameIndex: number }) {
			decoded.push(frameIndex);
			return {
				image: {
					displayWidth: 540,
					displayHeight: 960,
					index: frameIndex,
					close() {
						released++;
					},
				},
			};
		}
		close() {
			closed++;
		}
	}
	class Canvas {
		drawn = -1;
		constructor(
			public width: number,
			public height: number,
		) {}
		getContext() {
			return {
				drawImage: (image: { index: number }) => {
					this.drawn = image.index;
				},
			};
		}
	}
	Object.defineProperty(globalThis, "ImageDecoder", {
		configurable: true,
		value: Decoder,
	});
	Object.defineProperty(globalThis, "OffscreenCanvas", {
		configurable: true,
		value: Canvas,
	});
	const value = file();
	const first = await loadGifFrame(value, 0);
	expect(await loadGifFrame(value, 0.02)).toBe(first);
	const [second, third] = await Promise.all([
		loadGifFrame(value, 1),
		loadGifFrame(value, 2),
	]);
	expect(decoded).toEqual([0, 20, 40]);
	expect(second).not.toBe(third);
	expect(released).toBe(3);
	expect(await loadGifFrame(value, 8)).toBe(first);
	for (let repeat = 0; repeat < 3; repeat++) {
		expect(await loadGifFrame(value, 1)).toBe(second);
		expect(await loadGifFrame(value, 2)).toBe(third);
	}
	expect(decoded).toEqual([0, 20, 40]);
	for (let i = 1; i <= 10; i++) await loadGifFrame(value, i * 0.05);
	await loadGifFrame(value, 0);
	expect(decoded.at(-1)).toBe(0);
	expect(decoded.filter((index) => index === 0)).toHaveLength(2);
	releaseGifSource(value);
	await new Promise((resolve) => setTimeout(resolve, 0));
	expect(closed).toBe(1);
});
test("oversized, over-budget and truncated animation returns the still fallback", async () => {
	Object.defineProperty(globalThis, "ImageDecoder", {
		configurable: true,
		value: { isTypeSupported: async () => true },
	});
	for (const value of [
		new File([fixture(601)], "long.gif", { type: "image/gif" }),
		new File([bytes.subarray(0, bytes.length - 1)], "truncated.gif", {
			type: "image/gif",
		}),
		new File([new Uint8Array(MAX_GIF_BYTES + 1)], "large.gif", {
			type: "image/gif",
		}),
	]) {
		expect(await readGifFile(value)).toBeNull();
		expect(await loadGifFrame(value, 0)).toBeNull();
		expect(await loadGifFrame(value, 2)).toBeNull();
	}
});
test("decoder initialization and frame failures stay on the still fallback and close resources", async () => {
	for (const failure of ["ready", "count", "decode"]) {
		let closed = 0,
			attempts = 0;
		class Decoder {
			static async isTypeSupported() {
				return true;
			}
			tracks = {
				ready: Promise.resolve().then(() => {
					if (failure === "ready") throw new Error("broken");
				}),
				selectedTrack: { frameCount: failure === "count" ? 1 : 160 },
			};
			async decode() {
				attempts++;
				throw new Error("bad frame");
			}
			close() {
				closed++;
			}
		}
		Object.defineProperty(globalThis, "ImageDecoder", {
			configurable: true,
			value: Decoder,
		});
		const value = file();
		expect(await loadGifFrame(value, 0)).toBeNull();
		expect(await loadGifFrame(value, 1)).toBeNull();
		releaseGifSource(value);
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(closed).toBe(1);
		expect(attempts).toBe(failure === "decode" ? 1 : 0);
	}
});
test("browser-compatible delays clamp 0 and 10ms to 100ms, retaining 20ms", () => {
	for (const [delay, duration] of [
		[0, 0.2],
		[1, 0.2],
		[2, 0.04],
	])
		expect(readGifInfo(data(fixture(2, delay))).duration).toBe(duration);
});
