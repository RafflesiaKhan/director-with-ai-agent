# OpenCut Director with AI Agent

**An open-source video editor you can direct by chat.** Describe a video in chat. The Director writes the story, makes the pictures and the narration, and places everything on a normal timeline you can edit by hand.

It is built on [OpenCut Classic](https://github.com/opencut-app/opencut-classic), runs on your own computer, and uses your own AI provider keys. The editor itself works without any keys.

![The editor with a finished draft: scenes on the left, preview in the middle, the Director chat on the right, and the timeline below](docs/images/editor.jpg)

**Contents:** [What you can make](#what-you-can-make) · [Quick start](#quick-start) · [Your first video](#your-first-video) · [Director](#director) · [Editor agent](#editor-agent) · [HyperFrames](#hyperframes-motion-graphics-from-a-prompt) · [Styles and brand](#styles-and-brand-guidelines) · [Tools](#tools-and-libraries) · [Keys and costs](#keys-and-costs) · [Limits](#known-limits) · [Credits](#credits)

## What you can make

| Kind of video | How |
| --- | --- |
| Narrated story or history video | Director: story, scenes, pictures and voices |
| Vertical short with fast cuts and captions | Director for the shots, then the Editor agent for captions, zooms and sound |
| Animated explainer | HyperFrames: one prompt per chapter |
| Tutorial or screen recording | Import the recording, transcribe it, then cut it on the timeline |
| Short clip from a long recording | Ask the Director to find the moment and make it a new project |

## Quick start

### Option 1: Docker (easiest)

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/) and [Git](https://git-scm.com/downloads). FFmpeg, yt-dlp, Chromium and the HyperFrames CLI are included in the image.

```sh
git clone https://github.com/RafflesiaKhan/opencut-director-with-ai-agent.git
cd opencut-director-with-ai-agent
cp docker/.env.example .env
docker compose up
```

Open <http://localhost:3102>. The first build takes several minutes and needs about 5 GB of disk space. Give Docker 8 GB of memory if you can; the build fails with 2 GB. To use the AI features, add your keys to `.env` and start it again. The [Docker guide](docs/run-with-docker.md) covers each step, including Windows, updates and backups.

### Option 2: Run from source

You need [Bun](https://bun.sh). HyperFrames also needs Node and FFmpeg, and importing from a link needs [yt-dlp](https://github.com/yt-dlp/yt-dlp).

```sh
git clone https://github.com/RafflesiaKhan/opencut-director-with-ai-agent.git
cd opencut-director-with-ai-agent/apps/classic
bun install
cp .env.example .env.local
bun dev
```

Open <http://localhost:3000>. Put your keys in `.env.local` and restart after changing them. Projects are saved in a folder on disk; set `OPENCUT_WORKSPACE_DIR` to choose which one.

## Your first video

1. Open **Projects** and click **New project**.
2. Click **Director** at the top right and send:

   > Make a tiny morning story for children. A sunrise, then a bird saying hello. About eight seconds, with a narrator and two pictures.

3. Read the story in **Production draft** in the left panel. Ask for changes in the chat until you like it.
4. Ask the Director to place the scenes on the timeline.
5. In **Production draft → Generate scenes**, choose the pictures and voiceovers to make. Review the list before you start, because this step calls paid providers.
6. Click **Fit scenes to voiceovers**, then **Add sentence captions**.
7. Click **Edit** and ask the Editor agent to finish it, or edit the timeline yourself.
8. Click **Export**.

This needs a key for one chat provider and one voice provider. Scene pictures made through OpenArt need its command-line tool signed in, which works when you run from source.

## Director

The Director is a chat assistant that can see and change the open project. It asks questions, writes a draft for you to review, and only then builds.

![The Director's reply beside the production draft it saved, with nine scenes](docs/images/director-panels.jpg)

- **Story and scenes.** A Story Director writes the story and splits it into scenes and shots, with narration kept separate from the visual directions.
- **Pictures and voices per scene.** Generate one, or everything that is missing. Existing results are reused, and an interrupted run can continue.
- **Timing that follows the voice.** Scenes stretch to fit the narration, and captions use word timings.
- **Your choice of model.** OpenAI, Anthropic, xAI or Kimi, chosen per conversation.

**Prompts to try**

> Make a one-minute video about why we have seasons, with a friendly narrator.

> Suggest three styles from the library for a video about black holes.

> Use this video as a reference: *(link)*

> Find where I talk about the wifi password in this recording, and make that part its own video.

Only import videos you have the right to use.

## Editor agent

The **Edit** panel finishes a video. The agent writes an edit plan, you untick anything you don't want, and the rest is applied as one step you can undo.

![The Edit panel listing planned captions, music, transitions and emphasis for a vertical short](docs/images/editor-agent.jpg)

It can add:

- hook text, captions, emphasised words
- zoom punches, slow push-ins and transitions
- sound effects and music at set levels
- animated cards and callouts, which stay movable on the timeline

**Edit styles** (Fast, Story, Calm or your own) set the pace and what the agent may use. It can also learn a style from a reference video by measuring its cuts and looking at its frames.

**Prompts to try**

> Edit this as a fast short. Keep the captions, but no music.

> Make scene 3 calmer: no zooms, and a slow push-in on the picture.

> Learn the edit style from this reference: *(link)*. Tell me which values were measured and which were guessed.

## HyperFrames: motion graphics from a prompt

Describe an animation, and an agent writes the script and storyboard, records the narration, times the visuals to it and renders the video. The picture, voice, music and effects arrive as separate clips on the timeline. It uses [HyperFrames](https://github.com/heygen-com/hyperframes).

![An animated explainer made in the HyperFrames tab: a language model turns a sentence into tokens and probabilities](docs/images/hyperframes-example.gif)

*A few seconds from an explainer made in this tab.*

**A cheap first test** (silent, 5 seconds):

> Three coloured bars grow upward one after another like a bar chart, then a title "Growth" fades in above them. Navy background, bright yellow bars.

**A narrated explainer:**

> Explain why the sky is blue, for curious kids. Show sunlight as coloured rays hitting tiny air molecules, with the blue rays bouncing all over the sky. Flat, friendly illustration style, soft pastel colours.

For longer videos, make one chapter at a time. [Sample styles](sample-styles/README.md) has a complete worked example with settings.

## Styles and brand guidelines

**Style library.** Browse 160 ready-made looks, filter them by format, add one to your channel, or start a video in it.

![The style library, showing eight of its 160 styles](docs/images/style-library.jpg)

**Brand guidelines.** Describe your channel once: audience, tone, characters, voice, captions, pacing and editing style. The Director and the Editor agent follow it in every project that uses it. Two examples are included.

![The brand guideline form, with the brief that the Director reads](docs/images/brand-guidelines.jpg)

## Tools and libraries

Every tool is a tab in the editor's left panel and works without the Director. The [tool guide](apps/classic/README.md) explains each one.

### Make

![The HyperFrames, AI Voice, ElevenLabs and AI Image tabs](docs/images/tools-create.jpg)

| Tab | What it does | Needs |
| --- | --- | --- |
| HyperFrames | Turns a prompt into an animated clip | OpenAI, Anthropic, xAI, Kimi or DeepSeek key; ElevenLabs for narration |
| AI Voice | Narration with Gemini, or with [Voice Studio](https://github.com/debpalash/VoiceStudio) on your computer | Gemini key, or Voice Studio running |
| ElevenLabs | Narration with a voice search, samples and writing tips | ElevenLabs key |
| AI Image | One image from a prompt | Gemini or OpenAI key |
| Image Batcher | A sequence of images in one style, from a list of prompts | Gemini key |

### Find

![Stock photos, music, sound effects and people illustrations](docs/images/tools-media.jpg)

| Tab | What it does | Needs |
| --- | --- | --- |
| Stock Media | Photos from Openverse; photos and videos from Pexels and Pixabay | Openverse: nothing. Others: their key |
| Sounds | 5,790 sound effects and 1,208 songs, plus music from Openverse and Wikimedia, and a Freesound search | Freesound: its key. Others: nothing |
| Elements | 1,587 emoji, animated stickers, icons, logos, shapes, flags, people illustrations, memes and GIFs | GIFs: KLIPY key. Others: nothing |
| YouTube Get | Video details and thumbnails, plus ready-made download commands | Optional YouTube key |

Most sounds, songs and emoji download the first time you use them, so they need an internet connection. Imported media keeps its source and licence, and **Project credits** lists what to credit.

### Design

![Text styles, elements, colour filters and animations](docs/images/tools-design.jpg)

| Tab | What it does |
| --- | --- |
| Text | Ready-made headings, captions, highlights, lower thirds and word art, 73 animated titles, and ways to animate your own words |
| Colours | Recolours selected text and shapes together |
| Effects | 70 moving overlays, such as confetti and film grain, and 66 colour filters |
| Transitions | 57 transitions between clips, camera moves, and clips that animate in, out or while they play |
| Captions | Transcribes speech in your browser, with optional word highlighting |

These need no keys.

## Keys and costs

Add only the keys you want to use. When you run the editor on your computer, keys in `.env` or `.env.local` stay on its local server. Prompts, scripts and reference images are sent to the provider you choose, which bills your account.

| Key | Unlocks |
| --- | --- |
| `OPENAI_API_KEY` | Director, Editor agent, HyperFrames, images |
| `ANTHROPIC_API_KEY` | Director, Editor agent, HyperFrames |
| `XAI_API_KEY` | Director, Editor agent, HyperFrames |
| `MOONSHOT_API_KEY` | Director, Editor agent, HyperFrames (Kimi) |
| `DEEPSEEK_API_KEY` | HyperFrames only |
| `GEMINI_API_KEY` | Voices and images |
| `ELEVENLABS_API_KEY` | Voices, and exact word timings for captions |
| `PEXELS_API_KEY`, `PIXABAY_API_KEY`, `FREESOUND_API_KEY`, `KLIPY_API_KEY`, `YOUTUBE_API_KEY` | Stock media, sound effects, GIFs, video details |

The **Usage** page estimates what each model call cost, by provider and model, and lets you set budgets.

![The Usage page with a daily cost chart and a table of models](docs/images/usage.jpg)

*Sample data.*

## Known limits

- This is a personal project shared as it is. Expect rough edges, and back up projects you care about.
- It is made to run on your own computer. Don't put it on a public server with your keys in it.
- Use a current version of Chrome or Edge.
- OpenArt pictures don't work in the Docker version yet.
- The Docker image was tested on Apple silicon. The Intel/AMD image builds, but has not been run on that hardware.
- AI results vary. Check facts, narration and captions before you publish.

## Built on OpenCut

This project started on 8 November 2026 from the last release of the OpenCut web editor, now archived as [opencut-classic](https://github.com/opencut-app/opencut-classic). The timeline, preview, export and core editing tools are the OpenCut team's work. The Director, Editor agent, HyperFrames tab, style library, brand guidelines and extra libraries were added here.

It is not affiliated with the OpenCut team, so please report problems with this version here and not to them. OpenCut itself is being rewritten in its [own repository](https://github.com/OpenCut-app/OpenCut).

The app lives in [`apps/classic`](apps/classic). To add a tool, see [Adding an extension](apps/classic/README.md#adding-an-extension).

## Credits

- [OpenCut](https://github.com/OpenCut-app/OpenCut) (MIT): the editor this is built on.
- [HyperFrames](https://github.com/heygen-com/hyperframes) (Apache-2.0): motion graphics.
- [Lemo-Opuscar](https://github.com/lemomo-ai/lemo-opuscar), [Anidoodle](https://github.com/alexgreensh/anidoodle) and [huashu-art-motion](https://github.com/alchaincyf/huashu-art-motion): the style library. The posters shown above are from Lemo-Opuscar by Lemomo (LemoLab), CC BY 4.0.
- [OpenFilm](https://github.com/openfilm/openfilm) (its own items, CC0): most sounds and songs, animated titles, stickers, overlays, colour filters and transitions. Emoji are [Fluent Emoji](https://github.com/microsoft/fluentui-emoji), © Microsoft (MIT).
- [Open Peeps and Humaaans](apps/classic/public/illustrations/README.md) by Pablo Stanley, [SFX Kit](https://github.com/wyzowl/sfx-kit) by Wyzowl, Iconify, Simple Icons, Openverse, Wikimedia Commons, Imgflip, KLIPY, Pexels, Pixabay and Freesound: media and catalogues.

## Licence

The code is [MIT](LICENSE), as inherited from OpenCut, except where a folder's notice says otherwise. Some bundled material has its own terms:

- [Style library](apps/classic/src/style-library/NOTICE.md): the Lemo-Opuscar style texts are CC BY-NC 4.0, so a commercial product or service needs their author's licence. Films you make with them are allowed.
- [HyperFrames skills](apps/classic/src/hyperframes/skills/NOTICE.md) and [overlay blocks](apps/classic/src/hyperframes/overlay-blocks/NOTICE.md)
- [Director skills](apps/classic/src/director/skills/NOTICE.md) and [Editor skills](apps/classic/src/editing/skills/NOTICE.md)
- [Sounds, music, emoji and motion library](apps/classic/src/openfilm-library/NOTICE.md)
- [Humaaans illustrations](apps/classic/public/illustrations/HUMAAANS-LICENSE.md): CC BY 4.0, credit required

Logos, memes and stock media belong to their owners.
