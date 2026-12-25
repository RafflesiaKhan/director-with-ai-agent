import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";

const credentialSchema = z.object({
	origin: z.literal("https://openart.ai"),
	clientId: z.string().min(1),
	accessToken: z.string().min(1),
	expiry: z.string().datetime({ offset: true }),
});
export function cliAuthFromCredential(raw: unknown) {
	const credential = credentialSchema.parse(raw);
	if (Date.parse(credential.expiry) <= Date.now() + 30_000)
		throw new Error("OpenArt CLI login needs refresh.");
	const refresh = () => {
		throw new Error(
			"Refresh the local OpenArt CLI login with openart account or openart login.",
		);
	};
	const auth: OAuthClientProvider = {
		redirectUrl: "http://127.0.0.1/callback",
		clientMetadata: {
			client_name: "Director with AI Agent using OpenArt CLI login",
			redirect_uris: ["http://127.0.0.1/callback"],
			token_endpoint_auth_method: "none",
		},
		clientInformation: () => ({ client_id: credential.clientId }),
		saveClientInformation: refresh,
		tokens: () => ({
			access_token: credential.accessToken,
			token_type: "Bearer",
		}),
		saveTokens: refresh,
		redirectToAuthorization: refresh,
		codeVerifier: () => "",
		saveCodeVerifier: refresh,
	};
	return {
		auth,
		fingerprint: createHash("sha256")
			.update(credential.accessToken)
			.digest("hex"),
	};
}
export async function readOpenArtCliAuth() {
	const root = homedir(),
		path = join(root, ".openart", "cli-credentials.json");
	try {
		let raw: unknown = JSON.parse(await readFile(path, "utf8"));
		const parsed = credentialSchema.safeParse(raw);
		if (!parsed.success) return null;
		if (Date.parse(parsed.data.expiry) <= Date.now() + 60_000) {
			// Fixed executable/arguments only; no model-supplied shell or file access.
			const env = { ...process.env };
			delete env.OPENART_TOKEN;
			await promisify(execFile)(
				join(root, ".local", "bin", "openart"),
				["account", "--json", "--no-input", "--timeout", "15s"],
				{ timeout: 20_000, maxBuffer: 128_000, env },
			);
			raw = JSON.parse(await readFile(path, "utf8"));
		}
		return cliAuthFromCredential(raw);
	} catch {
		return null;
	}
}
