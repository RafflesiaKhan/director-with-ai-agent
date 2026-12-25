import { expect, test } from "bun:test";
import { loadImageSource } from "@/services/renderer/nodes/image-node";
test("GIF still fallback freezes a readable frame and caches it across seeks", async () => {
	const originalImage = Object.getOwnPropertyDescriptor(globalThis, "Image");
	const originalCanvas = Object.getOwnPropertyDescriptor(
		globalThis,
		"OffscreenCanvas",
	);
	let current = 1,
		draws = 0;
	class Image {
		naturalWidth = 4;
		naturalHeight = 6;
		onload: (() => void) | null = null;
		set src(_value: string) {
			this.onload?.();
		}
	}
	class Canvas {
		frame = 0;
		constructor(
			public width: number,
			public height: number,
		) {}
		getContext() {
			return {
				drawImage: () => {
					this.frame = current;
					draws++;
				},
			};
		}
	}
	Object.defineProperty(globalThis, "Image", {
		configurable: true,
		value: Image,
	});
	Object.defineProperty(globalThis, "OffscreenCanvas", {
		configurable: true,
		value: Canvas,
	});
	try {
		const first = await loadImageSource(
			"blob:gif-still-regression",
			undefined,
			true,
		);
		expect(first.source).toBeInstanceOf(Canvas);
		expect(first.width).toBe(4);
		expect(first.height).toBe(6);
		current = 2;
		expect(
			await loadImageSource("blob:gif-still-regression", undefined, true),
		).toBe(first);
		expect((first.source as unknown as Canvas).frame).toBe(1);
		expect(draws).toBe(1);
	} finally {
		for (const [name, descriptor] of [
			["Image", originalImage],
			["OffscreenCanvas", originalCanvas],
		] as const) {
			if (descriptor) Object.defineProperty(globalThis, name, descriptor);
			else Reflect.deleteProperty(globalThis, name);
		}
	}
});
