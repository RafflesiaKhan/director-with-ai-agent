import {
	mkdir,
	readdir,
	readFile,
	realpath,
	stat,
	writeFile,
} from "node:fs/promises";
import { join, sep } from "node:path";
import { z } from "zod";
import { directorModels, directorProviders } from "@/director/models";
import { elevenLabsSpeechSchema, usesAudioTags } from "@/elevenlabs/elevenlabs";
import { elevenLabsKey, synthesizeSpeech } from "@/elevenlabs/server";
import { type AgentEvent, runAgent } from "@/hyperframes/agent";
import {
	createProjectTools,
	type LibraryAudioOptions,
	listSkillFiles,
	projectToolDefinitions,
	RENDER_PATH as AGENT_RENDER_PATH,
	runHyperframesCli,
} from "@/hyperframes/agent-tools";
import { MAX_PROMPT_CHARS, OPTIONAL_SKILL_IDS } from "@/hyperframes/options";
import {
	isProjectAssetPath,
	parseHyperframesSources,
	parseHyperframesLayout,
} from "@/hyperframes/layout";
import {
	hyperframesError as error,
	notLocalHyperframesRequest as notLocal,
	hyperframesWorkspaceRoot as workspaceRoot,
} from "@/hyperframes/server-request";
import { searchMusic, resolveMusicItem } from "@/music/providers";
import { downloadAudio, MAX_MUSIC_BYTES } from "@/music/download";
import { isMusicAudioUrl } from "@/music/types";
import { searchSfxKit, sfxAudioUrl } from "@/sfx-kit/catalogue";
import {
	hyperframesStyleBrief,
	hyperframesStyleSchema,
	readHyperframesStyle,
} from "@/style-library/hyperframes-style";

const RENDER_PATH = /^renders\/[\w][\w. -]*\.mp4$/;
const PROJECT_NAME = /^[\w][\w.-]{0,99}$/;
const MIME: Record<string, string> = {
	mp4: "video/mp4",
	wav: "audio/wav",
	mp3: "audio/mpeg",
	m4a: "audio/mp4",
	ogg: "audio/ogg",
};

async function latestRender(dir: string) {
	const names = await readdir(join(dir, "renders")).catch(() => []);
	let latest: { path: string; time: number } | null = null;
	for (const name of names) {
		const path = `renders/${name}`;
		if (!RENDER_PATH.test(path)) continue;
		const time = (await stat(join(dir, path))).mtimeMs;
		if (!latest || time > latest.time) latest = { path, time };
	}
	return latest?.path ?? null;
}

async function readAudioBody(body: ReadableStream<Uint8Array>) {
	const reader = body.getReader();
	const chunks: Uint8Array[] = [];
	let bytes = 0;
	for (;;) {
		const { value, done } = await reader.read();
		if (done) break;
		bytes += value.byteLength;
		if (bytes > MAX_MUSIC_BYTES)
			throw new Error("Audio library import exceeds 50 MB.");
		chunks.push(value);
	}
	const result = new Uint8Array(bytes);
	let offset = 0;
	for (const chunk of chunks) {
		result.set(chunk, offset);
		offset += chunk.byteLength;
	}
	return result;
}

function libraryAudio(): LibraryAudioOptions {
	return {
		async search(library, query, signal) {
			if (library === "sfx")
				return searchSfxKit(query, "")
					.slice(0, 20)
					.map((sound) => ({
						id: sound.id,
						provider: "SFX Kit",
						name: sound.name,
						url: sfxAudioUrl(sound),
						license: "CC0 1.0",
						licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
					}));
			const results = (
				await Promise.allSettled([
					searchMusic({ provider: "openverse", query, page: 1 }, signal),
					searchMusic({ provider: "wikimedia", query, page: 1 }, signal),
				])
			)
				.filter(
					(
						result,
					): result is PromiseFulfilledResult<
						Awaited<ReturnType<typeof searchMusic>>
					> => result.status === "fulfilled",
				)
				.flatMap(({ value }) => value.items);
			if (!results.length)
				throw new Error("Music providers unavailable. Try another search.");
			return results.map(({ id, provider, title, ...source }) => ({
				id,
				provider,
				name: title,
				...source,
			}));
		},
		async import(library, id, provider, signal) {
			if (library === "sfx") {
				const sound = searchSfxKit("", "").find((item) => item.id === id);
				if (!sound) throw new Error("SFX Kit sound not found.");
				const audio = await downloadAudio(sfxAudioUrl(sound), signal, {
					allowUrl: (url) =>
						url.startsWith("https://raw.githubusercontent.com/wyzowl/sfx-kit/"),
				});
				return {
					bytes: await readAudioBody(audio.body),
					extension: audio.extension,
					source: {
						assetId: sound.id,
						provider: "SFX Kit",
						url: sfxAudioUrl(sound),
						license: "CC0 1.0",
						licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
					},
				};
			}
			if (provider !== "openverse" && provider !== "wikimedia")
				throw new Error("Choose Openverse or Wikimedia music.");
			const item = await resolveMusicItem(provider, id, signal);
			if (!item || !isMusicAudioUrl(item.audioUrl))
				throw new Error("Music item has no supported download or licence.");
			const audio = await downloadAudio(item.audioUrl, signal);
			return {
				bytes: await readAudioBody(audio.body),
				extension: audio.extension,
				source: {
					assetId: item.id,
					provider:
						item.provider === "openverse" ? "Openverse" : "Wikimedia Commons",
					url: item.url,
					license: item.license,
					licenseUrl: item.licenseUrl,
					creator: item.creator,
					attribution: item.attribution,
					duration: item.duration,
				},
			};
		},
	};
}

export async function GET(request: Request) {
	const refused = notLocal(request);
	if (refused) return refused;

	const root = workspaceRoot();
	const params = new URL(request.url).searchParams;
	const project = params.get("project");
	const file = params.get("file");

	try {
		if (!project) {
			const entries = await readdir(root, { withFileTypes: true }).catch(
				() => [],
			);
			const projects = [];
			for (const entry of entries) {
				if (!PROJECT_NAME.test(entry.name)) continue;
				const dir = join(root, entry.name);
				if (!(await stat(join(dir, "index.html")).catch(() => null))) continue;
				projects.push({ name: entry.name, render: await latestRender(dir) });
			}
			projects.sort((a, b) => a.name.localeCompare(b.name));
			return Response.json(
				{ projects },
				{ headers: { "Cache-Control": "no-store" } },
			);
		}

		if (!PROJECT_NAME.test(project)) return error("Invalid project.", 400);
		const dir = await realpath(join(root, project)).catch(() => null);
		if (!dir) return error("HyperFrames project not found.", 404);

		if (!file) {
			const rawSources = await readFile(
				join(dir, "assets", "audio", "sources.json"),
				"utf8",
			)
				.then((text) => {
					try {
						return JSON.parse(text);
					} catch {
						return {};
					}
				})
				.catch(() => ({}));
			const layout = parseHyperframesLayout(
				await readFile(join(dir, "index.html"), "utf8"),
				parseHyperframesSources(rawSources),
			);
			return Response.json(
				{ layout, render: await latestRender(dir) },
				{ headers: { "Cache-Control": "no-store" } },
			);
		}

		if (!isProjectAssetPath(file) && !RENDER_PATH.test(file)) {
			return error("Invalid file.", 400);
		}
		// Resolve links so a file inside the project cannot point outside it.
		const path = await realpath(join(dir, file)).catch(() => null);
		if (!path?.startsWith(dir + sep)) return error("File not found.", 404);
		const type = MIME[path.split(".").pop()?.toLowerCase() ?? ""];
		if (!type) return error("Unsupported media type.", 415);
		return new Response(await readFile(path), {
			headers: { "Content-Type": type, "Cache-Control": "no-store" },
		});
	} catch (cause) {
		return error(
			cause instanceof Error ? cause.message : "HyperFrames request failed.",
			500,
		);
	}
}

const RUN_TIMEOUT = 30 * 60_000;
const generateSchema = z
	.object({
		prompt: z.string().trim().min(1).max(MAX_PROMPT_CHARS),
		provider: z.enum(["openai", "anthropic", "xai", "deepseek", "kimi"]),
		model: z.string().min(1).max(100),
		// null: the script sets the length.
		seconds: z.number().int().min(3).max(120).nullable(),
		skills: z.array(z.enum(OPTIONAL_SKILL_IDS)).max(3).default([]),
		voice: elevenLabsSpeechSchema
			.pick({ voiceId: true, modelId: true, speed: true })
			.nullable()
			.default(null),
		style: hyperframesStyleSchema.nullable().default(null),
	})
	.strict();

// About 2.2 spoken words (roughly 13 characters) a second, with headroom for
// a few retakes. A script-length video gets the whole cap, about seven
// minutes of speech.
const narrationBudget = (seconds: number | null) =>
	seconds === null ? 6000 : Math.min(6000, Math.round(seconds * 25) + 300);

function systemPrompt({
	skills,
	seconds,
	narration,
	style,
}: {
	skills: string[];
	seconds: number | null;
	narration: { modelId: string; budget: number } | null;
	style: string | null;
}) {
	const common = [
		"You are the HyperFrames video agent inside the OpenCut video editor. You make one motion-graphics video by writing the HTML, CSS and GSAP files of a HyperFrames project, checking it and rendering it.",
		`You have no shell and cannot see the picture. Your only tools are read_skill, list_files, read_file, write_file, check, render${narration ? " and generate_narration" : ""}, search_library_audio and import_library_audio. Where a skill says to run \`npx hyperframes check\`, call check; where it says to render, call render. Every other command (init, preview, snapshot, Studio, the desktop app, catch-up, history, usage, registry add, media-use, tts) is unavailable here: skip those steps and never mention them.`,
		`Skill files you can read: ${skills.join(", ")}.`,
		"Start by reading hyperframes/SKILL.md, hyperframes/references/format.md and hyperframes/references/motion.md. Then read the SKILL.md of every other skill in the list and only the references it points to that fit this video. Follow the HyperFrames render contract exactly.",
		"The project is already scaffolded from the blank example: read index.html before changing it.",
		"The creator cannot answer during the run. Work in one pass with no stops: do not ask questions, offer options or wait for approval. Where a skill says to ask or to offer choices, decide yourself and note the assumption in one line. Write no SPEC.md or REVIEW.md.",
		"Use no images, footage, fonts or other assets from the network beyond the GSAP script already in index.html. Draw everything with HTML, CSS and inline SVG. The video is 1920×1080 at 30 fps.",
		...(seconds === null || seconds > 20
			? [
					"Build the video from sub-compositions: one file per scene or per few frames in compositions/ (for example compositions/scene-1.html), each mounted from index.html as hyperframes/references/format.md describes. Keep every file under about 300 lines and write them one at a time. Never write the whole video in a single file: a reply that long is cut off.",
				]
			: []),
	];
	const mode = narration
		? [
				seconds === null
					? "This video is narrated. Let the script set the length: write as much narration as the prompt needs, short or long, within the narration budget. Work in this order:"
					: `This video is narrated. Aim for about ${seconds} seconds of narration, roughly ${Math.round(seconds * 2.2)} spoken words. Work in this order:`,
				[
					`1. Write SCRIPT.md: the spoken narration only, split into frames f01, f02, … of one idea each, no more than about 19 words per frame.${skills.includes("video-storytelling") ? " Write it with video-storytelling." : ""}`,
					`2. Write STORYBOARD.md: for each frame, the visible action that carries its line.${skills.includes("visual-storyboarding") ? " Plan it with visual-storyboarding." : ""}`,
					`3. For each frame in order, call generate_narration with its id and only the words to be spoken. The voice model is ${narration.modelId}: ${usesAudioTags(narration.modelId) ? "it follows short bracketed delivery tags such as [warm] or [short pause] and ignores <break> tags; never put spoken words inside brackets." : 'it reads brackets aloud, so use no tags; for an exact pause write <break time="0.8s" />, sparingly.'}${skills.includes("narration") ? " Follow narration/SKILL.md for wording, numbers and names." : ""} Spell out numbers, symbols and abbreviations. The whole video has a budget of ${narration.budget} narration characters, retakes included. Keep each returned length.`,
					"4. Lay out time from the measured lengths, never from estimates: f01 starts at 0.4 s, and each later frame starts 0.35 s after the previous one ends (up to 1 s at a change of section). The root data-duration is the last frame's end plus 1 s. Never trim, stretch or overlap the narration.",
					'5. In index.html put one audio element per frame directly inside the root, for example <audio id="voice-f01" class="clip" src="assets/audio/f01.mp3" data-start="0.4" data-duration="3.512" data-track-index="3" data-volume="1"></audio>, using each frame\'s start and measured length; keep every voice clip on data-track-index 3. Time each frame\'s visuals inside its own window so every action lands on its words.',
					"6. Add music and sound effects from the editor libraries when they improve the story: search_library_audio first, then import_library_audio for selected results. Use only returned paths, keep ids beginning with music or sfx, and do not edit assets/audio/sources.json yourself because the import tool saves validated provenance. Do not use network URLs in the project.",
				].join("\n"),
			]
		: [
				`This video has no narration. Add music and sound effects from the editor libraries when they improve the story: search_library_audio first, then import_library_audio for selected results. Use only returned paths, keep ids beginning with music or sfx, and do not edit assets/audio/sources.json yourself because the import tool saves validated provenance. Do not use network URLs in the project. ${seconds === null ? "Make it as long as the story needs, short or long, and set the root data-duration to that length." : `It is ${seconds} seconds long: set the root data-duration to ${seconds}.`}`,
			];
	return [
		...common,
		...(style ? [style] : []),
		...mode,
		"Finish in this order: call check and fix every error, then call render, then reply with one or two plain sentences describing the video. Say it is rendered only if render succeeded.",
	].join("\n\n");
}

// Streams one generation run as newline-delimited JSON events.
export async function POST(request: Request) {
	const refused = notLocal(request);
	if (refused) return refused;
	const input = generateSchema.safeParse(
		await request.json().catch(() => null),
	);
	if (!input.success) return error("The HyperFrames request is invalid.", 400);
	const {
		prompt,
		provider,
		model: modelId,
		seconds,
		skills,
		voice,
		style: styleRef,
	} = input.data;
	const style = styleRef ? await readHyperframesStyle(styleRef) : null;
	if (styleRef && !style)
		return error("That library style is not in the catalogue.", 400);
	const model = directorModels.find(
		({ id, provider: owner }) => id === modelId && owner === provider,
	);
	if (!model) return error("Select an available model for this provider.", 400);
	const keyName = directorProviders[provider].key;
	const key = process.env[keyName]?.trim();
	if (!key)
		return error(
			`Add ${keyName} to apps/classic/.env.local, then restart Classic.`,
			503,
		);
	const voiceKey = voice ? elevenLabsKey() : null;
	if (voice && !voiceKey)
		return error(
			"Add ELEVENLABS_API_KEY to apps/classic/.env.local, then restart Classic.",
			503,
		);
	const runSkills = ["hyperframes", ...new Set(skills)];
	const budget = narrationBudget(seconds);

	const root = workspaceRoot();
	const project = `clip-${new Date().toISOString().replace(/\D/g, "").slice(0, 14)}`;
	const skillsDir = join(process.cwd(), "src", "hyperframes", "skills");
	const abort = new AbortController();
	const signal = AbortSignal.any([
		request.signal,
		abort.signal,
		AbortSignal.timeout(RUN_TIMEOUT),
	]);
	const encoder = new TextEncoder();

	const stream = new ReadableStream<Uint8Array>({
		async start(controller) {
			const send = (
				event:
					| AgentEvent
					| { type: "status"; text: string }
					| { type: "narration"; characters: number }
					| { type: "done"; project: string; text: string }
					| { type: "error"; message: string },
			) => {
				try {
					controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
				} catch {
					// The page stopped listening; the abort signal ends the run.
				}
			};
			try {
				send({ type: "status", text: "Creating the HyperFrames project" });
				await mkdir(root, { recursive: true });
				const init = await runHyperframesCli(
					[
						"init",
						project,
						"--example",
						"blank",
						"--non-interactive",
						"--skip-skills",
					],
					{ cwd: root, signal, timeout: 180_000 },
				);
				const projectDir = join(root, project);
				if (!(await stat(join(projectDir, "index.html")).catch(() => null)))
					throw new Error(
						`HyperFrames could not create the project. ${init.stderr.slice(-300)}`,
					);

				if (style) await writeFile(join(projectDir, "STYLE.md"), style.text);
				send({ type: "status", text: `Writing the video with ${model.label}` });
				const { text } = await runAgent({
					provider,
					model: model.id,
					effort: model.effort,
					key,
					system: systemPrompt({
						skills: await listSkillFiles(skillsDir, runSkills),
						seconds,
						narration: voice ? { modelId: voice.modelId, budget } : null,
						style: style ? hyperframesStyleBrief(style.entry) : null,
					}),
					prompt: `${prompt}\n\nLength: ${seconds === null ? "as long as the script needs" : `about ${seconds} seconds`}.`,
					tools: projectToolDefinitions({
						narration: Boolean(voice),
						library: true,
					}),
					runTool: createProjectTools({
						projectDir,
						skillsDir,
						skills: runSkills,
						signal,
						narration:
							voice && voiceKey
								? {
										maxCharacters: budget,
										onSpoken: (characters) =>
											send({ type: "narration", characters }),
										speak: async (text, speakSignal) =>
											new Uint8Array(
												await (
													await synthesizeSpeech({
														key: voiceKey,
														text,
														...voice,
														signal: speakSignal,
													})
												).arrayBuffer(),
											),
									}
								: undefined,
						library: libraryAudio(),
					}),
					maxRequests: voice ? 70 : 40,
					signal,
					onEvent: send,
				});
				if (
					!(await stat(join(projectDir, AGENT_RENDER_PATH)).catch(() => null))
				)
					throw new Error(
						"The agent finished without rendering a video. Its files are kept in the project.",
					);
				send({ type: "done", project, text });
			} catch (cause) {
				send({
					type: "error",
					message: signal.aborted
						? request.signal.aborted || abort.signal.aborted
							? "Stopped. Files written so far are kept."
							: "The run reached its 30-minute limit. Files written so far are kept."
						: cause instanceof Error
							? cause.message
							: "HyperFrames generation failed.",
				});
			} finally {
				try {
					controller.close();
				} catch {
					// Already closed by a cancelled stream.
				}
			}
		},
		cancel() {
			abort.abort();
		},
	});
	return new Response(stream, {
		headers: {
			"Content-Type": "application/x-ndjson",
			"Cache-Control": "no-store",
		},
	});
}
