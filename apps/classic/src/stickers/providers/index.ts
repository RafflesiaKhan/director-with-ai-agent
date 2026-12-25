import { motionGraphicsProvider } from "./motion-graphics";
import { stickersRegistry } from "../registry";
import type { StickerProvider } from "@/stickers/types";
import { flagsProvider } from "./flags";
import { emojiProvider } from "./emoji";
import { iconsProvider } from "./iconify";
import { logosProvider } from "./logos";
import { shapesProvider } from "./shapes";

import { illustrationsProvider } from "./illustrations";
import { memesProvider } from "./memes";
import { gifsProvider } from "./gifs";

const defaultProviders: StickerProvider[] = [
	motionGraphicsProvider,
	emojiProvider,
	iconsProvider,
	logosProvider,
	flagsProvider,
	shapesProvider,
	illustrationsProvider,
	memesProvider,
	gifsProvider,
];

export function registerDefaultStickerProviders({
	providersToRegister = defaultProviders,
}: {
	providersToRegister?: StickerProvider[];
} = {}): void {
	for (const provider of providersToRegister) {
		if (stickersRegistry.has(provider.id)) {
			continue;
		}
		stickersRegistry.register(provider.id, provider);
	}
}
