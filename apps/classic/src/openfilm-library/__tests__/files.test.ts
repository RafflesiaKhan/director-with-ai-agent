import { afterEach, expect, test } from "bun:test";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GET } from "@/app/api/openfilm-library/file/route";
import sounds from "../data/sounds.json";
import { libraryFile } from "../files";

const realFetch = globalThis.fetch;
const roots: string[] = [];
afterEach(async () => {
	globalThis.fetch = realFetch;
	for (const root of roots.splice(0))
		await rm(root, { recursive: true, force: true });
});
const temporary = async () => {
	const root = await mkdtemp(join(tmpdir(), "library-"));
	roots.push(root);
	return root;
};
const sha = String(sounds[0][4]);
const signal = AbortSignal.timeout(5000);

test("only files named in the catalogue can be asked for", async () => {
	let calls = 0;
	globalThis.fetch = (async () => {
		calls++;
		return new Response("x");
	}) as unknown as typeof fetch;
	const headers = { host: "localhost:3000" };
	for (const value of ["", "../../etc/passwd", "a".repeat(64)]) {
		const response = await GET(
			new Request(
				`http://localhost:3000/api/openfilm-library/file?sha256=${encodeURIComponent(value)}`,
				{ headers },
			),
		);
		expect(response.status).toBe(404);
	}
	expect(calls).toBe(0);
});

test("a download with the wrong checksum is refused and never kept", async () => {
	const root = await temporary();
	globalThis.fetch = (async () =>
		new Response("not the sound")) as unknown as typeof fetch;
	await expect(libraryFile(sha, { root, signal })).rejects.toThrow("checksum");
	globalThis.fetch = (async () => {
		throw new Error("offline");
	}) as unknown as typeof fetch;
	await expect(libraryFile(sha, { root, signal })).rejects.toThrow("offline");
});

test("a damaged saved copy is not served", async () => {
	const root = await temporary();
	await mkdir(join(root, "files"), { recursive: true });
	await writeFile(join(root, "files", sha), "damaged");
	globalThis.fetch = (async () =>
		new Response("gone", { status: 404 })) as unknown as typeof fetch;
	await expect(libraryFile(sha, { root, signal })).rejects.toThrow("404");
});

test("the site may send a file on to its own file address, and nowhere else", async () => {
	const asked: string[] = [];
	const sendTo = (address: string) => {
		asked.length = 0;
		globalThis.fetch = (async (url: string) => {
			asked.push(url);
			return asked.length === 1
				? new Response(null, { status: 302, headers: { location: address } })
				: new Response("not the sound");
		}) as unknown as typeof fetch;
	};
	sendTo(`https://assets.openfilm.dev/blobs/${sha}`);
	await expect(libraryFile(sha, { root: null, signal })).rejects.toThrow(
		"checksum",
	);
	expect(asked[1]).toBe(`https://assets.openfilm.dev/blobs/${sha}`);
	sendTo("http://127.0.0.1/secret");
	await expect(libraryFile(sha, { root: null, signal })).rejects.toThrow("302");
	expect(asked).toHaveLength(1);
});
