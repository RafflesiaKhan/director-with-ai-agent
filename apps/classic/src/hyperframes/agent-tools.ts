import { execFile } from "node:child_process";
import {
	mkdir,
	readdir,
	readFile,
	realpath,
	stat,
	writeFile,
} from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { z } from "zod";
import { parseHyperframesSources, type HyperframesAudioSource } from "./layout";

// Pinned so a new release cannot change the render contract under the skills.
export const HYPERFRAMES_PACKAGE = "hyperframes@0.10.2";
export const RENDER_PATH = "renders/video.mp4";
const MAX_FILE_BYTES = 300_000;
const MAX_READ_CHARS = 60_000;
const WRITABLE = /\.(?:html|css|js|json|md|svg|txt)$/i;
const HIDDEN = new Set(["node_modules", ".hyperframes", ".git", "renders"]);
const MAX_NARRATION_CALLS = 60;
const MAX_LIBRARY_IMPORTS = 8;

export type RunCli = (
	args: string[],
	options: { cwd: string; signal: AbortSignal; timeout: number },
) => Promise<{ code: number; stdout: string; stderr: string }>;

export const runHyperframesCli: RunCli = (args, { cwd, signal, timeout }) =>
	new Promise((done) => {
		execFile(
			"npx",
			["--yes", HYPERFRAMES_PACKAGE, ...args],
			{ cwd, signal, timeout, maxBuffer: 20 * 1024 * 1024 },
			(error, stdout, stderr) => {
				const code = error
					? typeof error.code === "number"
						? error.code
						: 1
					: 0;
				done({ code, stdout, stderr });
			},
		);
	});

const path = z.string().trim().min(1).max(300);
const schemas = {
	read_skill: z.object({ path }).strict(),
	list_files: z.object({}).strict(),
	read_file: z.object({ path }).strict(),
	write_file: z
		.object({ path, content: z.string().max(MAX_FILE_BYTES) })
		.strict(),
	check: z.object({}).strict(),
	render: z.object({}).strict(),
	generate_narration: z
		.object({
			id: z.string().regex(/^[a-z][a-z0-9-]{0,19}$/),
			text: z.string().trim().min(1).max(2000),
		})
		.strict(),
	search_library_audio: z
		.object({ library: z.enum(["sfx", "music"]), query: path })
		.strict(),
	import_library_audio: z
		.object({
			library: z.enum(["sfx", "music"]),
			id: path,
			// Nullable, not optional: OpenAI strict tools need every property listed as required.
			provider: z.string().trim().max(30).nullable(),
			name: z.string().trim().min(1).max(100),
		})
		.strict(),
};
type ToolName = keyof typeof schemas;

const descriptions: Record<ToolName, string> = {
	read_skill:
		"Read one skill file, by the path shown in the skill list (for example hyperframes/SKILL.md).",
	list_files: "List the files in this video project with their sizes.",
	read_file: "Read a text file in this video project.",
	write_file:
		"Create or replace a text file in this video project (html, css, js, json, md, svg, txt). Send the complete file content.",
	check:
		"Run the HyperFrames checker on the project. Returns every finding with its fix hint. Run it after your last edit and fix all errors.",
	render:
		"Render the root composition to a video file. Only call it after check reports no errors.",
	generate_narration:
		"Speak one storyboard frame's narration with the creator's chosen voice and save it as assets/audio/<id>.mp3. Send only the words to be spoken, written for the chosen model. Returns the file path and its measured length in seconds. Calling again with the same id replaces that take.",
	search_library_audio:
		"Search the editor's existing bundled SFX Kit or free Openverse/Wikimedia music library. It returns ids and licence/source metadata; use import_library_audio for one result.",
	import_library_audio:
		"Download one result from the editor's existing audio libraries into assets/audio and save its licence/attribution in the project manifest. Use the returned path in an <audio> element.",
};

export const projectToolDefinitions = ({
	narration,
	library = true,
}: {
	narration: boolean;
	library?: boolean;
}) =>
	(Object.keys(schemas) as ToolName[])
		.filter(
			(name) =>
				(narration || name !== "generate_narration") &&
				(library || !name.includes("library_audio")),
		)
		.map((name) => ({
			name,
			description: descriptions[name],
			parameters: z.toJSONSchema(schemas[name]),
		}));

export type ProbeDuration = (
	file: string,
	signal: AbortSignal,
) => Promise<number>;

export const probeDuration: ProbeDuration = (file, signal) =>
	new Promise((done, fail) => {
		execFile(
			"ffprobe",
			[
				"-v",
				"error",
				"-show_entries",
				"format=duration",
				"-of",
				"csv=p=0",
				file,
			],
			{ signal, timeout: 30_000 },
			(error, stdout) => {
				const seconds = Number.parseFloat(stdout);
				if (error || !(seconds > 0))
					fail(new Error("Could not measure the narration audio."));
				else done(seconds);
			},
		);
	});

export interface NarrationOptions {
	speak: (text: string, signal: AbortSignal) => Promise<Uint8Array>;
	maxCharacters: number;
	probe?: ProbeDuration;
	onSpoken?: (characters: number) => void;
}

export interface LibraryAudioResult {
	id: string;
	provider: string;
	name: string;
	url: string;
	license: string;
	licenseUrl: string;
	creator?: string;
	attribution?: string;
	duration?: number;
}

export interface LibraryAudioOptions {
	search: (
		library: "sfx" | "music",
		query: string,
		signal: AbortSignal,
	) => Promise<LibraryAudioResult[]>;
	import: (
		library: "sfx" | "music",
		id: string,
		provider: string | undefined,
		signal: AbortSignal,
	) => Promise<{
		bytes: Uint8Array;
		extension: string;
		source: HyperframesAudioSource;
	}>;
}

async function walk(root: string, dir = ""): Promise<string[]> {
	const lines: string[] = [];
	const entries = await readdir(join(root, dir), { withFileTypes: true });
	for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
		if (HIDDEN.has(entry.name)) continue;
		const relative = dir ? `${dir}/${entry.name}` : entry.name;
		if (entry.isDirectory()) lines.push(...(await walk(root, relative)));
		else if (entry.isFile())
			lines.push(
				`${relative} (${(await stat(join(root, relative))).size} bytes)`,
			);
	}
	return lines;
}

export async function listSkillFiles(skillsDir: string, skills: string[]) {
	return (await walk(skillsDir))
		.map((line) => line.replace(/ \(\d+ bytes\)$/, ""))
		.filter(
			(file) => file.endsWith(".md") && skills.includes(file.split("/")[0]),
		);
}

// Keeps a model-supplied path inside `root`, including through links.
async function inside(root: string, relative: string) {
	const target = resolve(root, relative);
	if (!target.startsWith(root + sep))
		throw new Error("Path is outside the project.");
	let existing = target;
	while (!(await stat(existing).catch(() => null)))
		existing = dirname(existing);
	const real = await realpath(existing);
	if (real !== root && !real.startsWith(root + sep))
		throw new Error("Path is outside the project.");
	return target;
}

function summarizeCheck(stdout: string) {
	const report = JSON.parse(stdout) as Record<string, unknown>;
	const findings: unknown[] = [];
	for (const [section, value] of Object.entries(report)) {
		const list = (value as { findings?: unknown })?.findings;
		if (!Array.isArray(list)) continue;
		for (const finding of list) {
			const { code, severity, message, fixHint, sourceFile, selector, time } =
				finding as Record<string, unknown>;
			if (severity === "info") continue;
			findings.push({
				section,
				severity,
				code,
				message,
				fixHint,
				sourceFile,
				selector,
				time,
			});
		}
	}
	return {
		ok: findings.every(
			(finding) => (finding as { severity: unknown }).severity !== "error",
		),
		findings: findings.slice(0, 40),
	};
}

export function createProjectTools({
	projectDir,
	skillsDir,
	skills,
	signal,
	runCli = runHyperframesCli,
	narration,
	library,
}: {
	projectDir: string;
	skillsDir: string;
	skills: string[];
	signal: AbortSignal;
	runCli?: RunCli;
	narration?: NarrationOptions;
	library?: LibraryAudioOptions;
}) {
	let spoken = 0;
	let narrationCalls = 0;
	let libraryImports = 0;
	// Every tool returns text for the model; failures are returned, not thrown,
	// so the model can correct itself.
	return async (name: string, args: unknown): Promise<string> => {
		try {
			if (!(name in schemas) || (name === "generate_narration" && !narration))
				return `Error: unknown tool "${name}".`;
			if (
				(name === "search_library_audio" || name === "import_library_audio") &&
				!library
			)
				return "Error: audio libraries are unavailable for this run.";
			const tool = name as ToolName;
			const input = schemas[tool].parse(args) as {
				path: string;
				content: string;
				id: string;
				text: string;
				library: "sfx" | "music";
				query: string;
				provider: string | null;
				name: string;
			};
			const root = await realpath(projectDir);
			switch (tool) {
				case "read_skill": {
					const skillsRoot = await realpath(skillsDir);
					if (
						!input.path.endsWith(".md") ||
						!skills.includes(input.path.split("/")[0])
					)
						return "Error: not one of the skills for this video.";
					return await readFile(await inside(skillsRoot, input.path), "utf8");
				}
				case "list_files":
					return (await walk(root)).join("\n") || "(empty project)";
				case "read_file": {
					const text = await readFile(await inside(root, input.path), "utf8");
					return text.length > MAX_READ_CHARS
						? `${text.slice(0, MAX_READ_CHARS)}\n[truncated: file has ${text.length} characters]`
						: text;
				}
				case "write_file": {
					if (
						!WRITABLE.test(input.path) ||
						input.path.split("/").some((part) => HIDDEN.has(part)) ||
						input.path === "assets/audio/sources.json"
					)
						return "Error: this file type or folder cannot be written.";
					const target = await inside(root, input.path);
					await mkdir(dirname(target), { recursive: true });
					await writeFile(target, input.content);
					return `Wrote ${input.path} (${input.content.length} characters).`;
				}
				case "check": {
					const result = await runCli(["check", "--json"], {
						cwd: root,
						signal,
						timeout: 240_000,
					});
					try {
						return JSON.stringify(summarizeCheck(result.stdout));
					} catch {
						return `Error: check did not finish (exit ${result.code}). ${result.stderr.slice(-1500)}`;
					}
				}
				case "render": {
					const result = await runCli(
						["render", ".", "--quality", "draft", "--quiet", "-o", RENDER_PATH],
						{ cwd: root, signal, timeout: 900_000 },
					);
					const file = await stat(join(root, RENDER_PATH)).catch(() => null);
					if (result.code !== 0 || !file?.size)
						return `Error: render failed (exit ${result.code}). ${(result.stderr || result.stdout).slice(-1500)}`;
					return `Rendered ${RENDER_PATH} (${file.size} bytes).`;
				}
				case "generate_narration": {
					if (!narration) return "Error: narration is off for this video.";
					if (++narrationCalls > MAX_NARRATION_CALLS)
						return "Error: the narration take limit for this video is reached.";
					if (spoken + input.text.length > narration.maxCharacters)
						return `Error: this line would pass the narration budget of ${narration.maxCharacters} characters (${spoken} used). Shorten the script.`;
					const audio = await narration.speak(input.text, signal);
					spoken += input.text.length;
					narration.onSpoken?.(spoken);
					const file = `assets/audio/${input.id}.mp3`;
					const target = await inside(root, file);
					await mkdir(dirname(target), { recursive: true });
					await writeFile(target, audio);
					const seconds = await (narration.probe ?? probeDuration)(
						target,
						signal,
					);
					return JSON.stringify({
						path: file,
						seconds: Math.round(seconds * 1000) / 1000,
						charactersUsed: spoken,
						charactersLeft: narration.maxCharacters - spoken,
					});
				}
				case "search_library_audio": {
					if (!library)
						return "Error: audio libraries are unavailable for this run.";
					return JSON.stringify(
						await library.search(input.library, input.query, signal),
					);
				}
				case "import_library_audio": {
					if (!library)
						return "Error: audio libraries are unavailable for this run.";
					if (libraryImports >= MAX_LIBRARY_IMPORTS)
						return "Error: the audio library import limit for this video is reached.";
					const imported = await library.import(
						input.library,
						input.id,
						input.provider ?? undefined,
						signal,
					);
					libraryImports++;
					const extension =
						imported.extension.replace(/[^a-z0-9]/gi, "").slice(0, 5) || "mp3";
					const manifestFile = "assets/audio/sources.json";
					const manifestTarget = await inside(root, manifestFile);
					const manifest = parseHyperframesSources(
						await readFile(manifestTarget, "utf8")
							.then((text) => {
								try {
									return JSON.parse(text);
								} catch {
									return {};
								}
							})
							.catch(() => ({})),
					);
					const stem =
						input.name.replace(/[^a-z0-9-]/gi, "-").toLowerCase() || "audio";
					let suffix = 0;
					let file = "";
					do {
						file = `assets/audio/${stem}${suffix ? `-${suffix}` : ""}.${extension}`;
						suffix++;
					} while (
						manifest[file] ||
						(await stat(join(root, file)).catch(() => null))
					);
					const target = await inside(root, file);
					await mkdir(dirname(target), { recursive: true });
					await writeFile(target, imported.bytes);
					manifest[file] = imported.source;
					await writeFile(manifestTarget, JSON.stringify(manifest, null, 2));
					return JSON.stringify({
						path: file,
						source: imported.source,
					});
				}
			}
		} catch (cause) {
			if (signal.aborted) throw cause;
			return `Error: ${cause instanceof Error ? cause.message : "tool failed"}`;
		}
	};
}
