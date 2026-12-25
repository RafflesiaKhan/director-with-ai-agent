import { afterEach, expect, spyOn, test } from "bun:test";
import { POST as chat } from "@/app/api/director/route";
import { POST as model } from "@/app/api/director/provider/route";
import { POST as image } from "@/app/api/ai-image/route";
import { GET as voices } from "@/app/api/elevenlabs/route";
import { POST as align } from "@/app/api/elevenlabs/align/route";
import { GET as gemini } from "@/app/api/gemini-voice/route";
import { GET as sounds } from "@/app/api/sounds/search/route";
import { GET as gifs } from "@/app/api/gifs/search/route";
import { POST as stock } from "@/app/api/stock-media/search/route";
import { keyHeader, keyProviders, type KeyProvider } from "./provider-keys";
import { providerKey } from "./server-keys";

const key = "test-hosted-credential";
const origin = "https://preview.example";
const local = "http://127.0.0.1:3102";
const originalVercelEnv = process.env.VERCEL_ENV;
const originalLocal = process.env.OPENCUT_LOCAL;
const originalOpenAI = process.env.OPENAI_API_KEY;
const originalGemini = process.env.GEMINI_API_KEY;
let mocked: ReturnType<typeof spyOn<typeof globalThis, "fetch">> | undefined;
afterEach(() => {
	mocked?.mockRestore();
	for (const [name, value] of Object.entries({
		VERCEL_ENV: originalVercelEnv,
		OPENCUT_LOCAL: originalLocal,
		OPENAI_API_KEY: originalOpenAI,
		GEMINI_API_KEY: originalGemini,
	})) {
		if (value === undefined) delete process.env[name];
		else process.env[name] = value;
	}
});

const project = {
	name: "Trial",
	scene: "Main",
	playhead: 0,
	duration: 0,
	clipCount: 0,
	clips: [],
	assetCount: 0,
	assets: [],
};
const question = {
	provider: "openai",
	model: "gpt-6-luna",
	question: "Help me plan the opening",
	project,
	history: [],
	brand: { channel: "", series: "", notes: "" },
};
function request(
	path: string,
	{
		provider,
		body,
		base = origin,
		headers,
	}: {
		provider?: KeyProvider;
		body?: object;
		base?: string;
		headers?: HeadersInit;
	} = {},
) {
	const requestHeaders = new Headers({
		host: new URL(base).host,
		origin: base,
		"sec-fetch-site": "same-origin",
		"x-forwarded-host": "localhost",
		...(provider ? { [keyHeader(provider)]: key } : {}),
		...(body ? { "content-type": "application/json" } : {}),
	});
	new Headers(headers).forEach((value, name) => {
		requestHeaders.set(name, value);
	});
	return new Request(base + path, {
		method: body ? "POST" : "GET",
		headers: requestHeaders,
		body: body && JSON.stringify(body),
	});
}

test("owner environment only works on loopback and Vercel can never opt into it", () => {
	delete process.env.VERCEL_ENV;
	process.env.OPENAI_API_KEY = "owner-secret";
	expect(
		providerKey(
			request("/api/director", { provider: "openai", base: local }),
			"openai",
		).key,
	).toBe("owner-secret");
	expect(
		providerKey(request("/api/director", { provider: "openai" }), "openai").key,
	).toBe(key);
	expect(providerKey(request("/api/director"), "openai").refused?.status).toBe(
		401,
	);
	process.env.VERCEL_ENV = "production";
	expect(
		providerKey(
			request("/api/director", {
				base: local,
				headers: { origin: `https://${new URL(local).host}` },
			}),
			"openai",
		).refused?.status,
	).toBe(401);
});

test("a spoofed localhost Host header never unlocks owner keys without the local flag", () => {
	delete process.env.VERCEL_ENV;
	delete process.env.OPENCUT_LOCAL;
	process.env.OPENAI_API_KEY = "owner-secret";
	const spoofed = providerKey(
		request("/api/director", {
			base: local,
			headers: { origin: `https://${new URL(local).host}` },
		}),
		"openai",
	);
	expect(spoofed.key).toBeUndefined();
	expect(spoofed.refused?.status).toBe(401);
});

test("hosted routes name the missing provider and call no upstream service", async () => {
	process.env.OPENAI_API_KEY = "owner-secret";
	process.env.GEMINI_API_KEY = "owner-gemini-secret";
	mocked = spyOn(globalThis, "fetch").mockResolvedValue(
		new Response(null, { status: 500 }),
	);
	const routes = [
		[() => chat(request("/api/director", { body: question })), "openai"],
		[
			() =>
				model(request("/api/director/provider?provider=openai", { body: {} })),
			"openai",
		],
		[
			() => image(request("/api/ai-image?provider=openai", { body: {} })),
			"openai",
		],
		[() => voices(request("/api/elevenlabs")), "elevenlabs"],
		[() => align(request("/api/elevenlabs/align", { body: {} })), "elevenlabs"],
		[() => gemini(request("/api/gemini-voice")), "gemini"],
		[
			() =>
				sounds(request("/api/sounds/search") as Parameters<typeof sounds>[0]),
			"freesound",
		],
		[() => gifs(request("/api/gifs/search")), "klipy"],
		[
			() =>
				stock(
					request("/api/stock-media/search", {
						body: {
							provider: "pexels",
							kind: "photo",
							query: "",
							page: 1,
							orientation: "all",
						},
					}),
				),
			"pexels",
		],
	] as const;
	for (const [call, provider] of routes) {
		const response = await call();
		expect(response?.status).toBe(401);
		expect(await response?.json()).toEqual({
			error: `Add your ${keyProviders[provider].label} key in Settings → Your API keys.`,
		});
	}
	expect(mocked).not.toHaveBeenCalled();
});

test("Director and Editor relay use only the hosted header; upstream credentials cannot return or log", async () => {
	process.env.OPENAI_API_KEY = "owner-secret";
	mocked = spyOn(globalThis, "fetch");
	const log = spyOn(console, "error").mockImplementation(() => {});
	try {
		const output = {
			output: [
				{
					type: "message",
					content: [
						{
							type: "output_text",
							text: JSON.stringify({ answer: key, clipIds: [] }),
						},
					],
				},
			],
		};
		mocked
			.mockResolvedValueOnce(Response.json(output))
			.mockResolvedValueOnce(Response.json(output))
			.mockResolvedValueOnce(Response.json({ secret: key }, { status: 401 }));
		const direct = await chat(
			request("/api/director", { body: question, provider: "openai" }),
		);
		const relay = await model(
			request("/api/director/provider?provider=openai", {
				body: { model: question.model, store: true },
				provider: "openai",
			}),
		);
		const invalid = await model(
			request("/api/director/provider?provider=openai", {
				body: { model: question.model },
				provider: "openai",
			}),
		);
		expect(direct.status).toBe(200);
		expect(relay.status).toBe(200);
		expect(invalid.status).toBe(502);
		for (const response of [direct, relay, invalid]) {
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			expect(await response.text()).not.toContain(key);
		}
		expect(mocked.mock.calls).toHaveLength(3);
		for (const [, init] of mocked.mock.calls) {
			expect(new Headers(init?.headers).get("Authorization")).toBe(
				`Bearer ${key}`,
			);
			expect(JSON.parse(String(init?.body)).store).toBe(false);
			expect(init?.redirect).toBe("error");
		}
		expect(log).not.toHaveBeenCalled();
	} finally {
		log.mockRestore();
	}
});

test("Gemini status, image proxy and hosted cross-site checks use the provider guard", async () => {
	mocked = spyOn(globalThis, "fetch").mockResolvedValueOnce(
		Response.json({ data: [{ b64_json: "dGVzdA==", revised_prompt: key }] }),
	);
	const status = await gemini(
		request("/api/gemini-voice", { provider: "gemini" }),
	);
	expect(await status.json()).toEqual({ configured: true });
	const imageRequest = {
		provider: "openai" as const,
		body: { model: "gpt-image-2", prompt: "draw a tree", n: 9 },
	};
	expect(
		(
			await image(
				request("/api/ai-image?provider=openai", {
					...imageRequest,
					headers: { "sec-fetch-site": "same-site", origin },
				}),
			)
		).status,
	).toBe(403);
	const result = await image(
		request("/api/ai-image?provider=openai", imageRequest),
	);
	expect(result.status).toBe(200);
	expect(await result.text()).not.toContain(key);
	expect(mocked.mock.calls).toHaveLength(1);
	expect(JSON.parse(String(mocked.mock.calls[0][1]?.body)).n).toBe(1);
});
