# Sample styles

Ready-to-use video styles for OpenCut's **HyperFrames** tab: each one is a look written down precisely enough that a model (or another AI agent) can produce matching scenes from a text brief, plus one complete worked example.

Brand guidelines (`brand/`, `channels/*/02-brand-guideline.md`) describe a channel. A sample style describes **how to make one kind of video**: palette, type, motion, how narration and visuals are paced, and how to split a long video into HyperFrames runs.

| Style | Kind of video | Example |
|---|---|---|
| [paper-and-red-explainer](paper-and-red-explainer/) | 10–15 min faceless tech explainer, animated diagrams on dotted paper, one accent red | [Transformers explained](paper-and-red-explainer/example-transformers-explained.md) (12 chapters, ~11 min) |

## Each style folder holds

- `style.md`: the reusable part. The **LOOK** block to paste into every HyperFrames brief, the HyperFrames settings, the pacing rules, and how to write a new video in this style.
- `example-*.md`: a full video written in the style, chapter by chapter. Each chapter is one HyperFrames run: narration, beats with times, and the illustrations to make.

## Using a sample

**By hand in OpenCut, step by step:**

1. Go to **Projects** and click **New project**. The editor opens.
2. In the left panel, click the **HyperFrames** tab.
3. Fill in the form, top to bottom:

   | Field | What to choose | Why |
   |---|---|---|
   | **Describe the video** | The chapter brief (see step 4) | This is the whole job: the more exact it is, the closer the result |
   | **Provider** | Anthropic | Gave the best scenes in the pilot |
   | **Length** | The chapter's "Length setting" from the example's table (45, 60 or 90 seconds) | The clip follows the narration, so pick the option just above it |
   | **Model** | Claude Sonnet 5.5 · $2.00 / $10.00 | Haiku 5.5 is cheaper but rougher; Opus 5.5 costs twice as much |
   | **Narration voice** | Daniel – Steady Broadcaster | Calm, neutral explainer voice (ElevenLabs). "No narration (silent)" makes a clip without voice |
   | **Skills → Storytelling script** | **Off** when you already wrote the narration | Otherwise the model rewrites your script |
   | **Skills → Visual storyboard** | **On** | Plans the beats before drawing them |
   | **Skills → Narration writing** | **Off** when you already wrote the narration | Otherwise the model rewrites your words |

   For a brand-new topic where you want the model to write the script, turn *Storytelling script* and *Narration writing* back **on** and describe the topic instead of pasting narration.

4. Write the brief in **Describe the video**, in this order:

   ```text
   <header line: length, video title, chapter name, 16:9>

   NARRATION — use these exact words, nothing added:
   "<the chapter's narration>"

   <the LOOK block from style.md>

   BEATS (time them to the narration):
   1. 0–5s: …
   2. 5–10s: …
   ```

5. Click **Generate video**. A chapter takes about 5–7 minutes. The activity line shows the steps, the tokens, the cost so far and the ElevenLabs characters. **Stop** cancels the run.
6. When it finishes, the clip is added to the timeline. If it isn't, click **Add to timeline** on the run, or on the project under *Saved HyperFrames projects*.
7. Add the chapter's illustrations (made in OpenArt with the prompt in `style.md`) as image layers above the clip.
8. Repeat for each chapter, placing the clips one after another.

**What it costs:** about $1–1.50 per chapter with Sonnet 5.5, plus about 650 ElevenLabs characters per 45 seconds of narration. The **Usage** page lists each run under the job "hyperframes" (model tokens) and "voice" (ElevenLabs).

**With another AI agent:** give it `style.md` and the example file and ask for a new topic "in this style, same format". The example shows the expected shape, length and level of detail.

## Rules for adding a style

- Write all narration ourselves. A style can be inspired by a video we like; the words and the example video must be our own.
- Prove it with a pilot: make one chapter in the HyperFrames tab, note the model, cost and what went wrong in `style.md`.
