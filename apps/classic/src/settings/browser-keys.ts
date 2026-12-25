import { isLocalWorkspace } from "@/services/storage/local-workspace";
import {
	keyHeader,
	providerIds,
	validKey,
	type KeyProvider,
} from "./provider-keys";

export const keysChanged = "opencut-api-keys-changed";
export const keySlot = (provider: KeyProvider) => `opencut:api-key:${provider}`;

const legacySessionSlots: Partial<Record<KeyProvider, string[]>> = {
	gemini: ["gemini_api_key", "opencut_gemini_api_key"],
	openai: ["openai_api_key"],
	pexels: ["opencut_stock_pexels_key"],
	pixabay: ["opencut_stock_pixabay_key"],
	youtube: ["youtube_get_google_api_key"],
};

export function browserKey(provider: KeyProvider): string {
	try {
		const slot = keySlot(provider);
		return (
			window.sessionStorage.getItem(slot) ??
			window.localStorage.getItem(slot) ??
			legacySessionSlots[provider]
				?.map((name) => window.sessionStorage.getItem(name))
				.find(Boolean) ??
			""
		);
	} catch {
		return "";
	}
}

export function remembersKey(provider: KeyProvider) {
	try {
		return (
			window.sessionStorage.getItem(keySlot(provider)) === null &&
			window.localStorage.getItem(keySlot(provider)) !== null
		);
	} catch {
		return false;
	}
}

export function saveBrowserKey(
	provider: KeyProvider,
	value: string,
	remember: boolean,
) {
	const key = value.trim();
	if (key && !validKey(key))
		throw new Error("Enter a valid API key without spaces.");
	const slot = keySlot(provider);
	const target = remember ? window.localStorage : window.sessionStorage;
	const other = remember ? window.sessionStorage : window.localStorage;
	if (key) target.setItem(slot, key);
	else target.removeItem(slot);
	other.removeItem(slot);
	if (!isLocalWorkspace())
		for (const legacy of legacySessionSlots[provider] ?? [])
			window.sessionStorage.removeItem(legacy);
	window.dispatchEvent(new Event(keysChanged));
}

export function forgetBrowserKeys() {
	for (const provider of providerIds) saveBrowserKey(provider, "", false);
}

export function subscribeToKeys(listener: () => void) {
	window.addEventListener(keysChanged, listener);
	window.addEventListener("storage", listener);
	return () => {
		window.removeEventListener(keysChanged, listener);
		window.removeEventListener("storage", listener);
	};
}

export function providerHeaders(
	providers: KeyProvider | readonly KeyProvider[],
	init?: HeadersInit,
) {
	const headers = new Headers(init);
	for (const provider of providerIds) headers.delete(keyHeader(provider));
	if (isLocalWorkspace()) return headers;
	for (const provider of typeof providers === "string"
		? [providers]
		: providers) {
		const key = browserKey(provider);
		if (validKey(key)) headers.set(keyHeader(provider), key);
	}
	return headers;
}

export function providerFetch(
	path: string,
	providers: KeyProvider | readonly KeyProvider[],
	init?: RequestInit,
) {
	if (!/^\/api\/[a-z][a-z0-9/-]*(?:\?[^#]*)?$/.test(path))
		throw new Error("Expected an OpenCut API path.");
	return fetch(path, {
		...init,
		headers: providerHeaders(providers, init?.headers),
		cache: "no-store",
		redirect: "error",
		mode: "same-origin",
	});
}
