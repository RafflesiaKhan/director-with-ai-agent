import { afterEach, beforeEach, expect, test } from "bun:test";
import {
	browserKey,
	forgetBrowserKeys,
	keySlot,
	providerFetch,
	providerHeaders,
	remembersKey,
	saveBrowserKey,
} from "./browser-keys";
import { keyHeader } from "./provider-keys";

function storage() {
	const entries = new Map<string, string>();
	return {
		getItem: (key: string) => entries.get(key) ?? null,
		setItem: (key: string, value: string) => entries.set(key, value),
		removeItem: (key: string) => entries.delete(key),
	};
}
const originalFetch = globalThis.fetch;
const originalWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
let browser: EventTarget & {
	location: { hostname: string };
	localStorage: ReturnType<typeof storage>;
	sessionStorage: ReturnType<typeof storage>;
};
beforeEach(() => {
	browser = Object.assign(new EventTarget(), {
		location: { hostname: "preview.example" },
		localStorage: storage(),
		sessionStorage: storage(),
	});
	Object.defineProperty(globalThis, "window", {
		value: browser,
		configurable: true,
	});
});
afterEach(() => {
	if (originalWindow)
		Object.defineProperty(globalThis, "window", originalWindow);
	else Reflect.deleteProperty(globalThis, "window");
	globalThis.fetch = originalFetch;
});

test("uses session storage by default, moves keys when remembered and forgets both stores", () => {
	saveBrowserKey("openai", " example ", false);
	expect(browser.sessionStorage.getItem(keySlot("openai"))).toBe("example");
	expect(browser.localStorage.getItem(keySlot("openai"))).toBeNull();
	saveBrowserKey("openai", "remembered", true);
	expect(remembersKey("openai")).toBe(true);
	expect(browser.sessionStorage.getItem(keySlot("openai"))).toBeNull();
	expect(browserKey("openai")).toBe("remembered");
	saveBrowserKey("gemini", "other-key", false);
	expect(() => saveBrowserKey("gemini", "invalid key", true)).toThrow();
	forgetBrowserKeys();
	expect(browserKey("openai")).toBe("");
	expect(browserKey("gemini")).toBe("");
});

test("sends only the requested provider key and retains ordinary headers", () => {
	saveBrowserKey("openai", "openai-key", false);
	saveBrowserKey("gemini", "gemini-key", true);
	const init = {
		[keyHeader("gemini")]: "wrong-key",
		"Content-Type": "application/json",
	};
	const headers = providerHeaders("openai", init);
	expect(headers.get(keyHeader("openai"))).toBe("openai-key");
	expect(headers.get(keyHeader("gemini"))).toBeNull();
	expect(headers.get("Content-Type")).toBe("application/json");
	browser.location.hostname = "127.0.0.1";
	expect(providerHeaders("openai", init).has(keyHeader("openai"))).toBe(false);
});

test("credential-bearing fetches reject off-origin and redirected destinations", async () => {
	expect(() =>
		providerFetch("//elsewhere.example/api/key", "openai"),
	).toThrow();
	globalThis.fetch = Object.assign(
		async (path: unknown, init?: RequestInit) => {
			expect(path).toBe("/api/director");
			expect(init?.redirect).toBe("error");
			expect(init?.cache).toBe("no-store");
			return new Response();
		},
		{ preconnect: originalFetch.preconnect },
	);
	await providerFetch("/api/director", "openai");
});

test("previous hosted session keys remain usable and Forget all removes them", () => {
	browser.sessionStorage.setItem("opencut_gemini_api_key", "legacy-gemini");
	browser.sessionStorage.setItem(
		"youtube_get_google_api_key",
		"legacy-youtube",
	);
	expect(providerHeaders("gemini").get(keyHeader("gemini"))).toBe(
		"legacy-gemini",
	);
	expect(providerHeaders("youtube").get(keyHeader("youtube"))).toBe(
		"legacy-youtube",
	);
	forgetBrowserKeys();
	expect(browserKey("gemini")).toBe("");
	expect(browserKey("youtube")).toBe("");
});
