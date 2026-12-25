---
name: narration
description: Write narration that ElevenLabs will speak well - sentence shape, pauses, emphasis, delivery tags, numbers and names, and how to choose the voice and model. Read before writing or revising any script that will be turned into a voiceover.
---

# Narration for ElevenLabs

Drawn from ElevenLabs' own prompting guides (checked 14 November 2026). The script is the only direction the voice gets: what you write is what it performs.

## Choose the model first

The model decides which controls work, so pick it before writing.

| Model | Use it for | Pauses | Delivery |
| --- | --- | --- | --- |
| `eleven_v4` | Default for video narration: most expressive | Ellipses, punctuation, `[short pause]`, `[long pause]` | Bracketed audio tags |
| `eleven_multilingual_v2` | Long, even narration where consistency matters most | `<break time="1.0s" />`, up to 3 seconds | Wording and punctuation only |
| `eleven_v3` | Dramatic or multi-speaker passages | Same as v4 | Bracketed audio tags |
| `eleven_flash_v2_5` | Cheap drafts and timing tests | `<break>` tags | Wording only; expand numbers yourself |

`<break>` tags are ignored by v3 and v4. Bracketed tags are read aloud by the v2 and Flash models. Never mix the two styles in one script.

## Choose the voice

- Filter by the `use_case` label (`narration`, `informative_educational`, `characters`) and by accent, age and gender, then listen to the sample before committing.
- A voice performs best the deliveries it was recorded with. A calm narrator will not shout convincingly, and a playful tag on a serious voice sounds wrong.
- Keep one voice for one narrator across the whole video.

## Write for the ear

- One idea per sentence. Aim for sentences a person can say in one breath.
- Use ordinary punctuation deliberately: it sets the rhythm. A full stop is a beat; a comma is half of one.
- An ellipsis (…) adds a weighted pause. An em dash marks an interruption or a turn.
- CAPITALS stress one word. Use them rarely, on the word that carries the meaning.
- Start a new paragraph where the thought changes. Paragraph breaks shape pacing more than any setting.
- Read the script aloud. Anything that trips the tongue will trip the voice.

## Spell out what can be misread

Write these as words, not symbols:

- Numbers and money: "forty-two dollars and fifty cents", not "$42.50".
- Dates and times: "January first, twenty twenty-six", "two thirty in the afternoon".
- Abbreviations and units: "Doctor", "kilometres", "percent".
- Web addresses and codes: "open cut dot app".
- Unusual names: respell them the way they sound ("Zhee-oh" for "Xio"), or on v4 give the IPA between slashes.

## Direct the delivery (v3 and v4 only)

- Put a short tag before the passage it governs: `[quiet, reflective]`, `[excited]`, `[whispers]`, `[sighs]`.
- Describe a voice quality, not an event. `[low, gravelly voice]` directs the narrator; `[applause]` produces a sound effect.
- Never put words that should be spoken inside brackets.
- Change the tag when the mood changes, not on every line.

```text
[Quiet, reflective] The lamp had burned low for hours. Nobody had come.

[Building tension, measured pace] Then the door opened… slowly.

[Softly, with wonder] On the table sat a single letter, still sealed.
```

## Pace and length

- Leave speed at 1.0 unless the take is clearly rushed or slow. The range is 0.7 to 1.2, and the extremes lower quality. Fix pacing in the writing first.
- Budget about two to two and a half spoken words per second, plus room for pauses. The real length is only known once the audio exists: measure it, then time the picture to it.
- Generate one audio file per scene or beat. Short takes are easier to redo and to place.

## Before generating

- Every sentence is something a person would actually say.
- No stage directions, scene labels or camera notes in the spoken text.
- Numbers, names and abbreviations are spelled the way they should sound.
- Pause and delivery marks match the chosen model.
- For a name or a line that must land, generate twice and keep the better take.
