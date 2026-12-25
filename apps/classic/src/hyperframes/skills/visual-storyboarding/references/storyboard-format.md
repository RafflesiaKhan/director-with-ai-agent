# Storyboard format

Write one `STORYBOARD.md`. The layout is HyperFrames' own storyboard file (frontmatter, then one `## Frame N — Title` section per frame with `- key: value` bullets), so HyperFrames can parse it and treat it as the person's storyboard. Keys it does not know are kept as extra data, which is where this skill's additions live. Another animation tool can read the same file as plain text.

## Frontmatter

```yaml
---
format: 1920x1080
duration: 60s            # estimate; the generated voice sets the real length
message: one line the viewer should be able to repeat
arc: the script's shape, e.g. Outcome → How → Irony
audience: who it is for
---
```

## Visual system

Put this section before the first frame. It is the part every frame depends on.

```markdown
## Visual system

**Look (provisional or agreed):** medium, ground, ink, the one accent and what it is reserved for.

**Stage:** the map, left to right or inside to outside, with each place named.

**Cast:**
| Thing | Drawn as | First seen |
|---|---|---|

**Marks:**
| Mark | Always means |
|---|---|

**Thread:** the object that stays in view, and its state at the start, at each turn, and at the end.

**Real assets needed:** logos or screens to source, not draw.
```

## Per frame

```markdown
## Frame 3 — Short name

- scene: one-line caption of the picture
- duration: 8s
- transition_in: continuous | cut | travel | match
- status: outline
- voiceover: "The exact narration for this frame."
- question: what the viewer is wondering as the frame starts
- action: who does what to what, in one or two sentences with verbs
- means: what the viewer should conclude from the action
- reads: event (on "anchor word"); next event (on "anchor word")
- text: the only words on screen, or none
- carries: in: what is inherited; out: what is left for the next frame
- sound: effects on visible actions, or none
```

Notes on the keys:

- `scene`, `duration`, `transition_in`, `status`, `voiceover`, `reads` and `sound` are HyperFrames keys. Use `status: outline` until a frame is built.
- `reads` normally carries time windows. Before the voice exists, anchor each event to the word it lands on; convert to seconds once the narration audio is measured.
- `duration` before the voice exists: spoken words ÷ 2.2, plus any hold. State in delivery that these are estimates.
- `transition_in: continuous` means the camera and stage carry on with no cut. Use `cut` only when the story jumps in place or time.
- `question`, `action`, `means`, `text` and `carries` are this skill's keys. `action` and `means` are the ones the review checks.
- Free text under the bullets is for anything the builder must know: what must not be shown yet, what is illustrative, which fact a picture rests on.

## After the frames

End with two short lists:

- **Simplifications:** where a picture is schematic or leaves something out, and the source it rests on.
- **Open points:** lines that were hard to show, choices the person should make, and assets still needed.
