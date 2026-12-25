---
name: visual-storyboarding
description: Turn a finished narration script into a scene-by-scene visual plan in which every spoken idea becomes a visible action, ready to hand to HyperFrames or another animation tool. Use whenever the user has a script or voiceover and wants a storyboard, shot list, scene plan, visual brief or "what should be on screen" for an explainer, motion-graphics or whiteboard video, or says a video's visuals were confusing, decorative, slide-like or did not match the narration.
---

# Visual Storyboarding

Plan what the viewer sees for each line of a script, before anything is animated. The output is a `STORYBOARD.md` that an animation tool can follow without guessing.

The job is translation, not decoration. The narration says what happened; the picture has to show it happening. A viewer should be able to follow the story from the pictures with the sound off, and a line between two boxes should be something that travels, opens or breaks, never a line that is merely there.

This skill does not write narration (that is `video-storytelling`), and it does not animate, render, pick voices or choose music.

## What you need first

- **The locked narration**, one sentence per line, with its beat map and visual thread if the script has them. Do not rewrite it here. If a line cannot be shown, or two lines need the same picture, report that back as a script problem.
- **A visual brief**: the channel's look, or a reference video. If there is none, propose one in a single line, mark it provisional, and keep the storyboard independent of it. The plan should survive a change of drawing style.
- **The facts behind the script**, so a picture never shows more than the sources support.

## 1. Build the world before the frames

Most confusing explainers fail here: each scene invents its own diagram, so the viewer relearns the picture every few seconds and nothing carries over. Decide these once, write them at the top of the storyboard, and hold them for the whole video.

- **Cast.** Every person, object and place the story needs the viewer to recognise, each with one design, drawn so it reads without a label. A real organisation or product is shown by its real logo or screen.
- **Stage.** One map with a fixed place for each cast member, so position carries meaning: inside or outside, before or after, ours or theirs. Prefer one continuous stage the camera moves across over separate scenes.
- **Marks.** A short legend, five entries at most, fixing what each kind of line, colour and bubble means: for example a solid wall is a rule, a moving slip is a message, the accent colour is anything outside the rules. A mark never changes meaning mid-video.
- **Thread.** The one object that stays in view and whose state tracks the story: a wall that gains gaps, a counter that climbs. Take it from the script's handle or visual thread.

## 2. Cut the script into frames

A frame is one idea and one main visible change. Start a new frame when the question the viewer is holding changes. Keep each frame to about 19 spoken words; split a longer passage at a sentence boundary. Keep the script's own sentences intact so each can cue a reveal.

## 3. Give every frame a visible action

For each frame, answer in this order:

1. **Question:** what is the viewer wondering as it starts?
2. **Action:** who does what to what, on screen, using the cast? Write it as a sentence with a verb. "The agent pushes a note up the delivery pipe" is an action. "Agents connected to shared storage" is a diagram.
3. **Meaning:** what should the viewer conclude from that action? If the meaning needs a label to be understood, the action is not doing its job yet.
4. **Reads:** which visible events land on which words. Nothing appears before the narration names it, and the pieces arrive across the frame, not all at the start.
5. **Carries:** what is already on screen from the previous frame, and what this frame leaves for the next. The thing that ends one frame should open the next.

Use [visual-grammar.md](references/visual-grammar.md) to choose the picture for each kind of line: a rule, a message, a failure, a number, a negation, a belief, a reveal. It also covers how to carry the script's flow in pictures: an open question as a visible gap, a "but" as an obstruction, a held-back reveal as something hidden in frame until its word.

Rules that keep pictures honest and readable:

- **Every line is an event.** A connector exists because something moves along it, and it is drawn when that happens.
- **One hero move per frame.** The eye can follow one thing. Everything else holds still or follows quietly.
- **Words on screen are names and numbers.** A viewer cannot read a sentence and listen to another at the same time. Never show the spoken sentence. Labels sit on the thing they name and arrive with it. No scene titles, numbering or bullet lists.
- **Change the same object.** When something changes state, alter the object already on screen instead of swapping in a new one, so the viewer sees the change.
- **Show only what is known.** A simplified or illustrative picture of a real system is fine when the storyboard says so. Do not draw specifics the sources do not give.

## 4. Write the storyboard

Use the format in [storyboard-format.md](references/storyboard-format.md). It is HyperFrames' own `STORYBOARD.md` layout with a few extra keys, so the file can be dropped into a HyperFrames project and followed as the person's storyboard. Durations are estimates until the real voice is generated; the voice sets the clock.

## 5. Review before handing off

Run [review.md](references/review.md). The central test: cover the narration, read only the actions in order, and write down what a stranger would say happened. If that retelling is missing a step of the script's causal chain, that frame's picture is not carrying its idea.

An author's review is a self-check. Say so in delivery, and list anything the viewer would still need the narration to understand.
