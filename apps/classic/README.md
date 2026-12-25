# OpenCut Classic: tool guide

The full OpenCut web editor (timeline, panels, media library, sounds, text, effects),
copied from the `video-studio` branch: the final OpenCut classic release (May 2, 2026)
plus the react-scan overlay removal. Upstream archived classic in
[opencut-app/opencut-classic](https://github.com/opencut-app/opencut-classic) while it
rewrites OpenCut in `apps/web` and `apps/desktop`; this copy is maintained here and is
the base for this editor's extensions.

It is a standalone Next.js app with its own `package.json` and `bun.lock`; `bun.lock`
pins the exact package versions `video-studio` ran with.

## Run it

```sh
cd apps/classic
bun install
cp .env.example .env.local   # then fill in the values you use
bun dev                      # http://localhost:3000
```

Optional local services (database for accounts and feedback, Redis for rate limits):

```sh
docker compose up -d
```

The editor itself works without them.

## Canva extension ports

Open a project and use the tabs in the left panel. Enter provider keys in each
tab's Settings. The keys stay in browser session storage, and the two image tabs
share a Gemini key.

| Tab | What to try |
| --- | --- |
| ElevenLabs | Choose a model and voice (with its sample), set the speed, write the script with the built-in writing tips, then add the MP3 to the timeline or download it. Needs `ELEVENLABS_API_KEY` in `.env.local`. |
| HyperFrames | Describe a motion-graphics video, choose provider, model, length, skills and an ElevenLabs voice (or none). The agent writes the script and storyboard, records each line, searches the bundled SFX Kit/Openverse/Wikimedia libraries when useful, imports licensed audio with attribution, times the animation to measured voice, renders, and adds separate video, voice, music and SFX clips to the timeline. Saved HyperFrames projects can be added again. |
| AI Image | Generate with Gemini or OpenAI, preview, then add or download the image. |
| Image Batcher | Enter one prompt per line, optionally add a style guide and references, then add a single result or the full sequence at the playhead. ZIP export is also available. |
| YouTube Get | Fetch metadata with a link or ID, add the thumbnail, or copy a `yt-dlp` command. The optional YouTube Data API key unlocks more metadata. Audio, video, and caption downloads run locally using those commands. |

The panels are ported from the sibling `canva-ai-integration-tools` repository.
The public YouTube oEmbed, thumbnail, and public Google Docs export requests use
Classic's local API route so they can load in the editor without browser CORS
issues. Paid generation requests go directly from the browser to their provider.

## Local Voice Studio narration

Run [Voice Studio](https://github.com/debpalash/VoiceStudio) on the same computer
as Classic. Set `VOICESTUDIO_URL=http://127.0.0.1:3900` in `.env.local`, then
restart Classic and open it at `http://localhost:3000` or its local port.

In a project, open **AI Voice → Provider → Voice Studio (local)**. Open Voice Studio
and let its local service start, then refresh the provider if needed. Pick its
active engine or one it reports as available, choose a saved voice or the engine
default, and enter up to 4,096 characters. Select OmniVoice explicitly to see
designed voices. Generate, preview the WAV, then add it at the playhead.

This connector uses Voice Studio's loopback speech interface and needs no API key
for the desktop app. The script is sent only to the local service. Gemini remains
available in the same panel.

## Sound effects

Open **Sounds → SFX** for 5,790 effects in one list. 320 come from Wyzowl's [SFX Kit](https://github.com/wyzowl/sfx-kit),
a CC0 collection. Search or filter by category, preview a sound,
then add it at the playhead. The catalog is bundled. Each original WAV loads on
demand from the [pinned revision](https://github.com/wyzowl/sfx-kit/tree/92780e7ab0cdfb557497a988089c47f46e8c7412)
and is saved in project media on import. No API key is required.
When you search, **More from the web** below the list searches Freesound for the same
words. It needs `FREESOUND_API_KEY`, and each result shows its licence. **Saved** keeps
the web sounds you mark with the heart.

## Adding an extension

Use a dedicated tab for a distinct workflow, or add a provider/category to an existing library such as Elements. Keep provider logic separate from its panel:

1. Put the feature in `src/<extension>/` (provider calls in their own file, the panel in
   `components/assets-view.tsx`).
2. Register the tab in `src/components/editor/panels/assets/assets-panel-store.tsx`
   (`TAB_KEYS` and `tabs`) and `src/components/editor/panels/assets/index.tsx` (`extensionViews` or `viewMap`). For an Elements collection, use `src/stickers/categories.ts` and `src/stickers/providers/index.ts` instead of adding another sidebar tab.
3. Reuse `src/media/use-add-extension-media.ts` for imported files and source/licence metadata. It processes media and batches asset creation with timeline insertion; native shapes keep their graphic command path.
4. Update these usage instructions with what the tool does and its remaining limits.

## Icons and logos

Open **Elements → Icons** for Lucide and Material Design Icons, or **Elements → Logos**
for Simple Icons, delivered through Iconify. No API key is needed. Search, select a
colour and click an item to add it at the playhead. Each card’s details menu links to its source
and licence/brand terms. The selected artwork is saved as a transparent PNG in
project media (up to 1024 pixels high), so reopening and exporting imported images
does not depend on Iconify being online. Source and licence metadata are retained
with the media. Imported icons use the existing image transform controls and undo.
The Logos tab browses the full Simple Icons catalogue in batches of 60, with a
labelled brand-name search and Load more logos button. The All tab keeps a short
starter selection. Search and first import require internet. Logos remain subject to individual brand
terms; the library does not grant trademark permissions. This first version uses
click-to-add; drag the imported image from Media for subsequent placements.

The Elements browser follows the supplied Canva references: a category home,
search at the top, suggested keywords, real recently used items, and compact
artwork tiles. Select a category, then use the back arrow to return. Appearance
settings hold the import colour; each tile’s details menu holds source/licence
links. Icons include Technology, Communication, Creative and Everyday collections.

Shapes provides 32 editable presets grouped into Basic shapes, Polygons,
Stars & bursts, Arrows and Outline frames. Presets reuse Classic’s native rectangle, ellipse, polygon and
star definitions, so fill, stroke, corners, sides and points remain editable.
Gallery previews use a neutral colour for visibility; inserted shapes retain
Classic’s default fill. Existing saved shape IDs continue to resolve.

## Stock Media: Pexels, Pixabay and Openverse

Open **Stock Media** in the left sidebar. Classic automatically uses server-side
`PIXABAY_API_KEY` and `PEXELS_API_KEY` values from `apps/classic/.env.local`.
Restart Classic after changing the environment file, then reload the editor.
Configured local keys appear as masked, read-only fields in Settings; the actual
key stays on the server and is never copied into browser storage. Environment
keys take precedence. If a provider has no environment key, enter its key in
Settings for the current browser session. Pixabay is selected automatically when
it is the only configured provider.

Search Photos or Videos, select orientation where the provider supports it,
preview, then Add to timeline. Results include creator/source links. Imports
retain source, creator and licence metadata and use normal undoable commands.

[Pexels currently pauses new API key issuance](https://www.pexels.com/api/)
(checked 13 November 2026); use an existing key or Pixabay. A configured key is not
a successful provider connection: provider access blocks are reported separately.
The latest live Pixabay attempt returned an HTTP 403 Cloudflare challenge, so
successful authenticated search/video import acceptance remains pending.

Pixabay video search has no orientation parameter, so that filter is disabled for
that route. Photo imports use Pexels originals or Pixabay's standard large image;
video imports select an available MP4 up to Full HD where possible. Downloads are
limited to 150 MB. Imported files remain saved with the project.

Searches are cached locally for 24 hours (required by Pixabay). The same-origin
search route uses local environment keys first, otherwise session keys, only for
the selected provider; it never returns them. The download route accepts only known stock-media/CDN hosts, validates
redirects and media types, and bounds download sizes. No provider SDK was added.

**Openverse (free, no key)** is a third source: photos only, limited to CC0 and
public-domain images, with scanned artwork excluded. Each image's own licence is
saved on import. Anonymous use allows 20 results per page, 20 searches a minute
and 200 a day (shared with Music); Openverse can be slow and sometimes returns
HTTP 504, so use Try again. For Pixabay, **Backgrounds only** limits search to its
backgrounds category; Openverse shows background suggestions instead.

## Music

Open **Sounds → Music** for 1,208 songs, then search Openverse or Wikimedia Commons, or
click a mood chip. From the web, only CC0, public-domain, CC BY and CC BY-SA tracks are shown. Play a preview,
then **+** adds the track at the playhead with its attribution saved; **Project
credits** lists and copies every saved credit. No API key is needed.

## Memes and GIFs

**Elements → Memes** browses 100 popular blank templates from Imgflip (no key).
Add one, then write captions with Text. Templates are usually copyrighted images;
check you have the right to use one before publishing.

**Elements → GIFs** searches KLIPY. Add `KLIPY_API_KEY` to `.env.local` (free key
from KLIPY's partner panel); it is used only by the local server. GIFs are added as
short muted MP4 clips so they animate in preview and export.

## Transparent GIF overlays

**Elements → Motion Graphics** contains 60 animated stickers. Open a preview, then
add one to the timeline. No provider key is needed. This collection does not
generate animations from prompts.

You can also add your own GIF through **Media → Import**. Animated GIFs retain
their duration and transparency, use timeline time for preview/export, and loop
when their image clip is extended. Use current Chrome or Edge with `ImageDecoder`
support for animation. Unsupported browsers, decoder failures, truncated files
and files exceeding animation limits fall back to a frozen browser-readable
image. These still imports use the normal image clip duration. Files the browser
cannot decode as an image still fail normally. Animation limits: 20 MB, 4096
pixels per dimension, 600 frames, and 256 million total frame pixels. MP4 composites the overlay over the project background; it does not
preserve alpha as a reusable transparent video.

A prompt-to-animation tool backed by OpenAI is requested
but remains unimplemented in this increment.

## Text styles and animations

**Text** offers 45 ready-made styles (Heading, Caption box, Lower third and more)
using free Google Fonts. Click **+** or drag a style onto the timeline; dragging
keeps the style. Font size is relative to the canvas: 1 unit is 1/90 of its height,
minimum 5.

**Transitions** animates selected clips: choose **In** or **Out**, a length, then
Fade, Rise, Zoom, Pop or a slide. Presets add ordinary keyframes in one undoable
step; fine-tune them in Properties. It also has 57 transitions that play over the cut
between two clips, and camera moves. Overlapping crossfades are not available yet.

## Local people illustrations

Open **Elements → Illustrations** for 92 Open Peeps and 36 Humaaans images, including four scene backgrounds. Search by collection and pose (for example `Open Peeps sitting`), open a preview, then **Add to timeline**. Browsing and importing use bundled local files; no API key or provider connection is needed. Load more reveals the remaining items in each collection.

Images are transparent PNGs at 1200 pixels on the longest side. They use the normal image controls, undo/redo, project storage and export. This is a library of ready-made figures and backgrounds, without a body-part composer. Open Peeps is CC0; the archived Humaaans files carry CC BY 4.0 and require credit to Pablo Stanley when sharing work that uses them. Source, artist and licence metadata are saved with imported media. Source records, preparation notes and the archive licence are in `public/illustrations/README.md` and `src/stickers/illustrations.json`.

## Colours and outline frames (Stage 4)

Select one or more timeline items, then open **Colours** in the left sidebar. Choose
**Graphic fill / text colour** or **Graphic stroke**, pick a swatch or custom colour,
and click **Apply**. One undo/redo restores the whole selection batch. Only selected
native graphics and text are supported; imported image/icon pixels stay unchanged.
Animated target colours are skipped and counted; edit those with Properties keyframes.
Stroke colour keeps the existing width: enable Stroke in Properties if it is hidden.

In **Elements → Shapes**, **Arrows** adds four directions with editable direction,
head length and shaft width. **Outline frames** adds rounded, circular, hexagonal
and diamond borders with transparent centers. Edit fill, stroke, corners/sides and
transform using the usual Properties tabs. Frames are editable border graphics;
they do not crop or mask an image. All these tools work locally without keys.
