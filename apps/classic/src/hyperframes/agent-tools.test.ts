import { afterAll, beforeAll, expect, test } from "bun:test";
import {
	mkdir,
	mkdtemp,
	readFile,
	realpath,
	rm,
	symlink,
	writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
	createProjectTools,
	listSkillFiles,
	type LibraryAudioOptions,
	type NarrationOptions,
	projectToolDefinitions,
	RENDER_PATH,
	type RunCli,
} from "./agent-tools";

let base = "";
let projectDir = "";
let skillsDir = "";
const calls: string[][] = [];
let cli: Awaited<ReturnType<RunCli>> = { code: 0, stdout: "", stderr: "" };
let onCli: (() => Promise<void>) | null = null;
const runCli: RunCli = async (args) => {
	calls.push(args);
	await onCli?.();
	return cli;
};
const tools = (narration?: NarrationOptions) =>
	createProjectTools({
		projectDir,
		skillsDir,
		skills: ["hyperframes"],
		signal: new AbortController().signal,
		runCli,
		narration,
	});

const library: LibraryAudioOptions = {
	search: async () => [
		{
			id: "music-1",
			provider: "Openverse",
			name: "Fixture music",
			url: "https://example.com/music",
			license: "CC0 1.0",
			licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
		},
	],
	import: async () => ({
		bytes: new TextEncoder().encode("audio"),
		extension: "mp3",
		source: {
			provider: "Openverse",
			assetId: "music-1",
			url: "https://example.com/music",
			license: "CC0 1.0",
			licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
			attribution: "Fixture attribution",
		},
	}),
};

beforeAll(async () => {
	base = await realpath(await mkdtemp(join(tmpdir(), "hyperframes-tools-")));
	projectDir = join(base, "project");
	skillsDir = join(base, "skills");
	await mkdir(join(projectDir, "node_modules", "x"), { recursive: true });
	await mkdir(join(skillsDir, "hyperframes", "references"), {
		recursive: true,
	});
	await writeFile(join(projectDir, "index.html"), "<html></html>");
	await writeFile(join(projectDir, "node_modules", "x", "a.js"), "x");
	await writeFile(join(skillsDir, "hyperframes", "SKILL.md"), "core skill");
	await mkdir(join(skillsDir, "narration"));
	await writeFile(join(skillsDir, "narration", "SKILL.md"), "narration");
	await writeFile(
		join(skillsDir, "hyperframes", "references", "motion.md"),
		"motion",
	);
	await writeFile(join(base, "secret.txt"), "secret");
	await symlink(join(base, "secret.txt"), join(projectDir, "link.txt"));
	await symlink(base, join(projectDir, "out"));
});

afterAll(() => rm(base, { recursive: true, force: true }));

test("lists only the chosen skills and reads one by its listed path", async () => {
	expect(await listSkillFiles(skillsDir, ["hyperframes"])).toEqual([
		"hyperframes/references/motion.md",
		"hyperframes/SKILL.md",
	]);
	expect(await tools()("read_skill", { path: "hyperframes/SKILL.md" })).toBe(
		"core skill",
	);
	expect(
		await tools()("read_skill", { path: "narration/SKILL.md" }),
	).toStartWith("Error:");
});

test("lists, writes and reads project files, hiding dependency folders and links", async () => {
	const run = tools();
	expect(await run("list_files", {})).toBe("index.html (13 bytes)");
	expect(
		await run("write_file", {
			path: "compositions/intro.html",
			content: "<template></template>",
		}),
	).toContain("Wrote compositions/intro.html");
	expect(await run("read_file", { path: "compositions/intro.html" })).toBe(
		"<template></template>",
	);
});

test("refuses paths outside the project, including through links", async () => {
	const run = tools();
	for (const path of ["../secret.txt", "/etc/passwd", "link.txt"]) {
		expect(await run("read_file", { path })).toStartWith("Error:");
	}
	expect(await run("read_skill", { path: "../secret.txt" })).toStartWith(
		"Error:",
	);
	for (const path of [
		"../escape.html",
		"out/escape.html",
		"node_modules/x/b.js",
		"run.sh",
		"assets/audio/sources.json",
	]) {
		expect(await run("write_file", { path, content: "x" })).toStartWith(
			"Error:",
		);
	}
	expect(await readFile(join(base, "secret.txt"), "utf8")).toBe("secret");
});

test("returns invalid calls to the model instead of throwing", async () => {
	const run = tools();
	expect(await run("delete_everything", {})).toStartWith("Error:");
	expect(await run("write_file", { path: "a.html" })).toStartWith("Error:");
});

test("summarizes checker findings and drops informational ones", async () => {
	cli = {
		code: 0,
		stderr: "",
		stdout: JSON.stringify({
			ok: true,
			layout: {
				findings: [
					{
						code: "sweep_static",
						severity: "warning",
						message: "Nothing moved.",
						fixHint: "Animate it.",
						sourceFile: "index.html",
						bbox: { x: 0 },
					},
				],
			},
			lint: {
				findings: [{ code: "no_timeline", severity: "error", message: "Bad." }],
			},
			audio: { findings: [{ code: "audio_none", severity: "info" }] },
		}),
	};
	const result = JSON.parse(await tools()("check", {}));
	expect(calls.at(-1)).toEqual(["check", "--json"]);
	expect(result.ok).toBe(false);
	expect(result.findings).toHaveLength(2);
	expect(result.findings[0]).toEqual({
		section: "layout",
		severity: "warning",
		code: "sweep_static",
		message: "Nothing moved.",
		fixHint: "Animate it.",
		sourceFile: "index.html",
	});
});

test("reports a render only when the video file exists", async () => {
	cli = { code: 1, stdout: "", stderr: "Chrome crashed" };
	expect(await tools()("render", {})).toContain("render failed");
	cli = { code: 0, stdout: "", stderr: "" };
	expect(await tools()("render", {})).toContain("render failed");
	onCli = async () => {
		await mkdir(join(projectDir, "renders"), { recursive: true });
		await writeFile(join(projectDir, RENDER_PATH), "mp4");
	};
	expect(await tools()("render", {})).toBe(
		`Rendered ${RENDER_PATH} (3 bytes).`,
	);
	onCli = null;
});

test("offers the narration tool only when narration is on", async () => {
	const names = (narration: boolean) =>
		projectToolDefinitions({ narration }).map(({ name }) => name);
	expect(names(false)).not.toContain("generate_narration");
	expect(names(true)).toContain("generate_narration");
	expect(
		await tools()("generate_narration", { id: "f01", text: "Hello." }),
	).toStartWith("Error: unknown tool");
});

test("speaks a line, saves it in the project and returns its measured length", async () => {
	const spokenTexts: string[] = [];
	const reported: number[] = [];
	const run = tools({
		speak: async (text) => {
			spokenTexts.push(text);
			return new TextEncoder().encode("mp3");
		},
		probe: async (file) => {
			expect(file).toBe(join(projectDir, "assets", "audio", "f01.mp3"));
			return 2.4567;
		},
		maxCharacters: 20,
		onSpoken: (characters) => reported.push(characters),
	});
	expect(
		JSON.parse(
			await run("generate_narration", { id: "f01", text: "Hello there." }),
		),
	).toEqual({
		path: "assets/audio/f01.mp3",
		seconds: 2.457,
		charactersUsed: 12,
		charactersLeft: 8,
	});
	expect(
		await readFile(join(projectDir, "assets", "audio", "f01.mp3"), "utf8"),
	).toBe("mp3");
	expect(reported).toEqual([12]);
	// The budget counts every take, and invalid ids never reach the voice.
	expect(
		await run("generate_narration", { id: "f02", text: "One more line." }),
	).toContain("narration budget");
	expect(
		await run("generate_narration", { id: "../x", text: "Hi." }),
	).toStartWith("Error:");
	expect(spokenTexts).toEqual(["Hello there."]);
});

test("searches and imports library audio inside the project with provenance", async () => {
	const run = createProjectTools({
		projectDir,
		skillsDir,
		skills: ["hyperframes"],
		signal: new AbortController().signal,
		runCli,
		library,
	});
	expect(
		JSON.parse(
			await run("search_library_audio", { library: "music", query: "piano" }),
		),
	).toHaveLength(1);
	expect(
		JSON.parse(
			await run("import_library_audio", {
				library: "music",
				id: "music-1",
				provider: "openverse",
				name: "Fixture Music",
			}),
		),
	).toMatchObject({ path: "assets/audio/fixture-music.mp3" });
	expect(
		JSON.parse(
			await run("import_library_audio", {
				library: "music",
				id: "music-1",
				provider: "openverse",
				name: "Fixture Music",
			}),
		),
	).toMatchObject({ path: "assets/audio/fixture-music-1.mp3" });
	expect(
		await readFile(join(projectDir, "assets/audio/sources.json"), "utf8"),
	).toContain("Fixture attribution");
});

test("every tool lists all its properties as required, as OpenAI's strict tools need", () => {
	for (const tool of projectToolDefinitions({ narration: true })) {
		const schema = tool.parameters as {
			properties?: Record<string, unknown>;
			required?: string[];
		};
		expect([...(schema.required ?? [])].sort()).toEqual(
			Object.keys(schema.properties ?? {}).sort(),
		);
	}
});
