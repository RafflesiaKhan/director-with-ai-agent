import { afterEach, expect, test } from "bun:test";
import { POST } from "./route";

const original = globalThis.fetch;
afterEach(() => {
	globalThis.fetch = original;
});
const credential = "fake-key-that-must-not-be-returned";
function request(
	provider: string,
	key?: string,
	origin = "https://preview.example",
) {
	return new Request(
		`https://preview.example/api/provider-keys/test?provider=${provider}`,
		{
			method: "POST",
			headers: {
				host: "preview.example",
				origin,
				...(key ? { [`X-OpenCut-Key-${provider}`]: key } : {}),
			},
		},
	);
}

test("test route sends only a catalog request and discards the provider body", async () => {
	globalThis.fetch = Object.assign(
		async (url: unknown, init?: RequestInit) => {
			expect(String(url)).toBe("https://api.openai.com/v1/models");
			expect(new Headers(init?.headers).get("Authorization")).toBe(
				`Bearer ${credential}`,
			);
			expect(init?.redirect).toBe("error");
			return new Response(credential);
		},
		{ preconnect: original.preconnect },
	);
	const response = await POST(request("openai", credential));
	expect(await response.json()).toEqual({ ok: true });
});

test("test route refuses missing keys and cross-origin calls", async () => {
	expect((await POST(request("openai"))).status).toBe(401);
	expect(
		(await POST(request("openai", credential, "https://other.example"))).status,
	).toBe(403);
	expect((await POST(request("unknown", credential))).status).toBe(400);
});

test("test route suppresses provider and transport error details", async () => {
	globalThis.fetch = Object.assign(
		async () => new Response(credential, { status: 401 }),
		{ preconnect: original.preconnect },
	);
	const denied = await POST(request("openai", credential));
	expect(denied.status).toBe(422);
	expect(await denied.text()).not.toContain(credential);
	globalThis.fetch = Object.assign(
		async () => {
			throw new Error(credential);
		},
		{ preconnect: original.preconnect },
	);
	const unavailable = await POST(request("pixabay", credential));
	expect(unavailable.status).toBe(502);
	expect(await unavailable.text()).not.toContain(credential);
});
