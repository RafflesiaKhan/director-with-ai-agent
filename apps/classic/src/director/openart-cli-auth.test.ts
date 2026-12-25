import { expect, test } from "bun:test";
import { cliAuthFromCredential } from "./openart-cli-auth";
const credential = {
	origin: "https://openart.ai",
	clientId: "test-public-client",
	accessToken: "unit-test-access",
	refreshToken: "must-not-pass-to-sdk",
	expiry: new Date(Date.now() + 3600_000).toISOString(),
};
test("CLI OAuth reuse stays on the expected origin and passes only the access token to MCP", async () => {
	const result = cliAuthFromCredential(credential);
	expect(await result.auth.tokens()).toEqual({
		access_token: "unit-test-access",
		token_type: "Bearer",
	});
	expect(result.fingerprint).not.toContain(credential.accessToken);
	expect(await result.auth.clientInformation()).toEqual({
		client_id: "test-public-client",
	});
});
test("expired/wrong-origin CLI credentials cannot authenticate MCP and OAuth redirection never opens itself", () => {
	expect(() =>
		cliAuthFromCredential({ ...credential, origin: "https://example.com" }),
	).toThrow();
	expect(() =>
		cliAuthFromCredential({ ...credential, expiry: new Date(0).toISOString() }),
	).toThrow();
	const { auth } = cliAuthFromCredential(credential);
	expect(() =>
		auth.redirectToAuthorization(new URL("https://openart.ai/authorize")),
	).toThrow("Refresh");
});
