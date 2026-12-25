import {
	keyHeader,
	keyProviders,
	validKey,
	type KeyProvider,
} from "./provider-keys";

export function localProviderRequest(request: Request) {
	return (
		// Only the local dev script sets OPENCUT_LOCAL; no request header can opt in.
		process.env.OPENCUT_LOCAL === "1" &&
		process.env.VERCEL_ENV !== "production" &&
		process.env.VERCEL_ENV !== "preview" &&
		/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(
			request.headers.get("host") ?? "",
		)
	);
}

export function providerError(error: string, status: number) {
	return Response.json(
		{ error },
		{ status, headers: { "Cache-Control": "no-store" } },
	);
}

export function guardProviderRequest(request: Request) {
	const site = request.headers.get("sec-fetch-site");
	const origin = request.headers.get("origin");
	const host = request.headers.get("host");
	const scheme =
		localProviderRequest(request) ||
		(process.env.NODE_ENV === "development" &&
			new URL(request.url).protocol === "http:")
			? "http"
			: "https";
	if (
		!host ||
		(site && site !== "same-origin" && site !== "none") ||
		((origin || request.method !== "GET") && origin !== `${scheme}://${host}`)
	)
		return providerError("Open this feature from the same OpenCut page.", 403);
}

export function providerKey(request: Request, provider: KeyProvider) {
	const refused = guardProviderRequest(request);
	if (refused) return { refused };
	const { key: envName, label } = keyProviders[provider];
	if (localProviderRequest(request)) {
		const key = process.env[envName]?.trim();
		return key
			? { key }
			: {
					refused: providerError(
						`Add ${envName} to apps/classic/.env.local, then restart Classic.`,
						503,
					),
				};
	}
	const key = request.headers.get(keyHeader(provider))?.trim() ?? "";
	return validKey(key)
		? { key }
		: {
				refused: providerError(
					`Add your ${label} key in Settings → Your API keys.`,
					401,
				),
			};
}

// A provider may include credentials in a success payload or pagination URL.
export function scrubProviderJson(value: unknown, key: string): unknown {
	const urlKey = encodeURIComponent(key);
	return JSON.parse(JSON.stringify(value), (_field, item: unknown) =>
		typeof item === "string"
			? item.replaceAll(key, "[redacted]").replaceAll(urlKey, "[redacted]")
			: item,
	);
}
