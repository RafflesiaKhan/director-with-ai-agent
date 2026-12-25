# Paper-and-red explainer

A calm, faceless explainer for technical topics, 10–15 minutes. One continuous animated canvas of word chips, arcs, bars and charts on warm dotted paper, with ink-engraved illustrations for people, places and objects. Only black, off-white and one deep red. Inspired by the look of high-performing AI explainers on YouTube; the words and the example are our own.

Best for: "X explained in N minutes" on AI, science, engineering, economics. Anything where one concrete example can be followed through every chapter.

## LOOK block (paste into every HyperFrames brief)

```text
LOOK (strict):
- Background: warm off-white paper (#F1EFE8) with a fine dotted grid and faint grey circuit-board traces in the corners. Big moments switch to near-black (#141414) or full deep red (#B3202A) backgrounds.
- Only three colours: black, off-white, one deep red. No gradients, no other hues. Grey (#9A9A9A) only for dimmed or inactive items.
- Type: bold grotesk sans (Inter, weight 800) for big words and numbers; an elegant condensed serif (Playfair Display or Libre Caslon) for words-as-objects and labels; red italic serif for keywords as they are named ("token", "query", "softmax").
- Words appear as rounded "chips": off-white cards with a thin black border and soft drop shadow, serif text. A chip is highlighted by filling it red with off-white text. Small grey position numbers can sit under a row of chips.
- Numbered steps use a red circle badge with a white number (1, 2, 3) in the top-left corner.
- Connections are thin black or red arcs and lines; the important one is thicker and red.
- Numbers that matter are shown huge (grotesk, black or red), then shrink away.
- Calm, smooth motion: things slide in, scale up gently, highlight in red. One continuous canvas with soft pans between ideas, almost no hard cuts. Every new idea appears on screen when the narration says it.
- Never put text under or behind another object; keep captions clear of drawings.
```

## Illustration style (OpenArt)

People, buildings, machines and scenes are ink-engraved illustrations, never photos or flat icons:

```text
detailed ink engraving illustration, fine cross-hatching, black ink on warm cream paper, muted sepia shading, a few deep red (#B3202A) accents only, editorial woodcut style, clean white outline sticker edge, no text
```

Make them as images with a plain or transparent background. Today the HyperFrames run cannot place them in its scenes, so put them on the timeline as image layers above the HyperFrames clip at the beat's time. Logos (ChatGPT, Claude, Gemini…) are added the same way.

## HyperFrames settings

| Setting | Value |
|---|---|
| Provider / model | Anthropic · Claude Sonnet 5.5 (cheaper models give rougher scenes) |
| Length | The option just above the chapter's narration time; the clip follows the narration |
| Narration voice | Daniel – Steady Broadcaster (calm, neutral) |
| Skills | *Visual storyboard* on; *Storytelling script* and *Narration writing* **off** when the narration is written |

One HyperFrames run per chapter. The tab's maximum is 120 seconds, so a longer chapter is split in two runs (see chapter 5 of the example).

## Pacing rules

- Narration about **140 words per minute**: calm, plain sentences, no hype.
- A new visual beat every **3–6 seconds**; each beat shows exactly what the sentence says.
- **One running example** carries the whole video (in the example: "The trophy didn't fit in the suitcase because it was too big"). Return to it in every chapter, so viewers never have to learn a new picture.
- Open with a question the viewer already half-knows ("what does the T stand for?") and a promise ("by the end you'll be able to explain it").
- Name each technical term once, in red italic, at the moment it is defined.
- End with a short recap (each idea in one line) and a small human story as the payoff.

## Writing a new video in this style

1. Pick the topic and the **running example**: one sentence, object or case that can be followed through every chapter.
2. Write 10–12 chapters of 20–120 seconds. Typical arc: hook → what the thing does → the old problem → the parts, step by step → why it won → where it went → its cost → recap → payoff story.
3. For each chapter write: length, NARRATION (word count ≈ seconds × 2.3), BEATS with times, and the illustrations to make.
4. Check every fact and number; explainers live on trust.
5. Pilot chapter 1 before making the rest.

## Pilot (13 December 2026)

Chapter 1 made in the HyperFrames tab: Claude Sonnet 5.5, 45-second setting, Daniel voice, about **$1.29** in model tokens plus ~650 ElevenLabs characters, about 6 minutes. Result 48 s.

Worked well: palette, paper and circuit texture, typed "ChatGP|T" opening, red title on black, crowd of figures, stacked paper with "15 pages", big "2017", poster with red rays, red ending card. Beats followed the narration.

Fix in the brief next time:

- No illustrations or logos: the run draws flat icons instead (gear for engine, empty easel). Add OpenArt images on the timeline.
- Only 6 of 8 chip labels appeared: list fewer items, or say "all N must be visible".
- A grey full-screen flash at ~6 s and an empty frame at ~15 s: ask for "no blank or dimmed full-screen frames".
- A caption sat behind an easel: covered by the last LOOK rule.

Full video estimate: about $15–20 in model tokens for 13 runs, plus illustrations.
