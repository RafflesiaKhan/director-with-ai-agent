export const MAX_GIF_BYTES = 20 * 1024 * 1024;
export type GifInfo = {
	width: number;
	height: number;
	frameEnds: number[];
	duration: number;
};

// GIF timing is read once; ImageDecoder handles colour tables, transparency and disposal.
export function readGifInfo(data: ArrayBuffer): GifInfo {
	const bytes = new Uint8Array(data);
	let offset = 0;
	const take = (length: number) => {
		if (offset + length > bytes.length) throw new Error("Incomplete GIF file.");
		const start = offset;
		offset += length;
		return start;
	};
	const byte = () => bytes[take(1)];
	const word = () => {
		const at = take(2);
		return bytes[at] | (bytes[at + 1] << 8);
	};
	if (bytes.length > MAX_GIF_BYTES)
		throw new Error("Animated GIFs must be 20 MB or smaller.");
	const signature = new TextDecoder().decode(bytes.subarray(take(6), 6));
	if (!["GIF87a", "GIF89a"].includes(signature))
		throw new Error("Invalid GIF file.");
	const width = word(),
		height = word();
	if (!width || !height || width > 4096 || height > 4096)
		throw new Error("GIF dimensions must be between 1 and 4096 pixels.");
	const packed = byte();
	take(2);
	if (packed & 128) take(3 * 2 ** ((packed & 7) + 1));
	const blocks = () => {
		let length = byte();
		while (length) {
			take(length);
			length = byte();
		}
	};
	const frameEnds: number[] = [];
	let delay = 100;
	let duration = 0;
	while (offset < bytes.length) {
		const marker = byte();
		if (marker === 0x3b) {
			if (!frameEnds.length) throw new Error("GIF contains no frames.");
			return { width, height, frameEnds, duration: duration / 1000 };
		}
		if (marker === 0x21) {
			const kind = byte();
			if (kind === 0xf9) {
				if (byte() !== 4) throw new Error("Invalid GIF frame control.");
				byte();
				delay = word() * 10;
				// Match browser playback: 0–10 ms frames display for 100 ms.
				if (delay <= 10) delay = 100;
				byte();
				if (byte() !== 0) throw new Error("Invalid GIF frame control.");
			} else blocks();
		} else if (marker === 0x2c) {
			take(8);
			const flags = byte();
			if (flags & 128) take(3 * 2 ** ((flags & 7) + 1));
			const codeSize = byte();
			if (codeSize < 2 || codeSize > 8)
				throw new Error("Invalid GIF image data.");
			blocks();
			duration += delay;
			frameEnds.push(duration);
			delay = 100;
			if (
				frameEnds.length > 600 ||
				width * height * frameEnds.length > 256_000_000
			)
				throw new Error(
					"GIF is too complex. Use at most 600 frames and 256 million total frame pixels.",
				);
		} else throw new Error("Invalid GIF block.");
	}
	throw new Error("Incomplete GIF file.");
}
export function gifFrameIndex(frameEnds: number[], seconds: number): number {
	const total = frameEnds[frameEnds.length - 1];
	if (!total || !Number.isFinite(seconds))
		throw new Error("Invalid GIF timing.");
	const time = Math.floor(Math.max(0, seconds) * 1000 + 1e-7) % total;
	return frameEnds.findIndex((end) => time < end);
}
// Animation support is optional; callers retain the ordinary still-image path.
export async function readGifFile(file: File) {
	try {
		if (file.size > MAX_GIF_BYTES) return null;
		const data = await file.arrayBuffer();
		const info = readGifInfo(data);
		if (
			info.frameEnds.length > 1 &&
			(typeof ImageDecoder === "undefined" ||
				!(await ImageDecoder.isTypeSupported("image/gif")))
		)
			return null;
		return { data, info };
	} catch {
		return null;
	}
}

type GifSource = {
	info: GifInfo;
	decoder: ImageDecoder | null;
	frames: Map<number, OffscreenCanvas>;
	failed: boolean;
	pending: Promise<void>;
};
const sources = new Map<File, Promise<GifSource | null>>();
function getSource(file: File): Promise<GifSource | null> {
	const existing = sources.get(file);
	if (existing) return existing;
	const pending = (async () => {
		const result = await readGifFile(file);
		if (!result) return null;
		const { data, info } = result;
		const decoder =
			info.frameEnds.length > 1
				? new ImageDecoder({ data, type: "image/gif", preferAnimation: true })
				: null;
		if (decoder) {
			try {
				await decoder.tracks.ready;
				if (decoder.tracks.selectedTrack?.frameCount !== info.frameEnds.length)
					throw new Error("GIF frame data is inconsistent.");
			} catch (error) {
				decoder.close();
				throw error;
			}
		}
		return {
			info,
			decoder,
			frames: new Map<number, OffscreenCanvas>(),
			failed: false,
			pending: Promise.resolve(),
		};
	})().catch(() => null);
	sources.set(file, pending);
	return pending;
}
export async function loadGifFrame(
	file: File,
	seconds: number,
): Promise<OffscreenCanvas | null> {
	const state = await getSource(file);
	if (!state?.decoder) return null;
	const decoder = state.decoder;
	const frameIndex = gifFrameIndex(state.info.frameEnds, seconds);
	const render = state.pending
		.then(async () => {
			if (state.failed) return null;
			const cached = state.frames.get(frameIndex);
			if (cached) {
				state.frames.delete(frameIndex);
				state.frames.set(frameIndex, cached);
				return cached;
			}
			const { image } = await decoder.decode({
				frameIndex,
				completeFramesOnly: true,
			});
			try {
				const canvas = new OffscreenCanvas(
					image.displayWidth,
					image.displayHeight,
				);
				const ctx = canvas.getContext("2d");
				if (!ctx) throw new Error("GIF canvas is unavailable.");
				ctx.drawImage(image, 0, 0);
				state.frames.set(frameIndex, canvas);
				// Keep phased copies warm without retaining the whole decoded animation.
				const pixels = canvas.width * canvas.height;
				while (
					state.frames.size > 1 &&
					(state.frames.size > 8 || state.frames.size * pixels > 8_000_000)
				) {
					const oldest = state.frames.keys().next().value;
					if (oldest !== undefined) state.frames.delete(oldest);
				}
				return canvas;
			} finally {
				image.close();
			}
		})
		.catch(() => {
			state.failed = true;
			state.frames.clear();
			decoder.close();
			return null;
		});
	state.pending = render.then(
		() => {},
		() => {},
	);
	return render;
}
export function releaseGifSource(file: File) {
	const pending = sources.get(file);
	sources.delete(file);
	void pending
		?.then((state) =>
			state?.pending.then(() => {
				if (!state.failed) state.decoder?.close();
			}),
		)
		.catch(() => {});
}
export function clearGifSources() {
	for (const file of sources.keys()) releaseGifSource(file);
}
