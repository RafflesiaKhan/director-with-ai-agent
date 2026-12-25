# Causal engineering walkthrough

Proposed preset; derived from five Rick The Engineer Shorts (13 November 2026 sample). These particular Shorts run 137–177 seconds, not 60 seconds. Use the structure at a suitable depth rather than copying their duration or vocabulary density.

## Voice and relationship
A patient technical peer reveals the machinery. Start with the viewer's familiar experience, then uncover the hidden representation or system. Prefer concrete verbs, named objects and short definitions. Humor is optional and secondary. The narrator knows the route, but the viewer is allowed to be new.

## Story engines supported by the sample
- **Evolving constraint:** begin with a working simple system; introduce a bottleneck; add the part that addresses it; explain the new tradeoff. The system-design sample at 00:16–01:29 builds one social app this way; 01:56–02:34 warns against adding everything at once.
- **Transformation pipeline:** show one input changing form through stages. The LLM sample moves from data to tokens, training, assistant behavior and deployment; its recap begins near 02:30.
- **Historical tradeoffs:** organize changes by the problems they address. The programming-languages sample connects its early history to a general tradeoff/ecosystem conclusion around 01:47–02:24.
- **Investigation:** follow a concrete example through different ways of inspecting it. Reverse engineering uses a game as the thread and ends with a compact conceptual reversal.

Do not apply the bottleneck pattern to a chronology whose causal links are unknown. Do not turn a single small explanation into a catalog of every related technology. The computer-vision sample is broader than a beginner's one-minute video can safely imitate.

## Writing decisions
Introduce the job, then the name: what work is waiting, who performs it, and what changes after completion. Reuse the same example for a second step. Ask the next question at the actual knowledge gap. End by giving the viewer a mental model they can transfer to another example.

For an incident, follow one agent and one access path. Establish what the package service normally permits before explaining how it enabled communication or an escape. Distinguish a shared service from a shared agent workspace.

## Original example: a photo-upload explanation
You upload a photo and the app says "done" in under a second. But the preview isn't there yet. So what exactly is done? Only the fast part. Saving your photo is quick; shrinking it into previews is slow, and if the app did both before answering, you'd be staring at a spinner. So it saves the photo, writes itself a note that says "make previews for this one", and answers you. That note sits on a queue until a worker picks it up and does the slow part. The app never did the work faster. It just stopped making you wait for it. Which leaves one question: what happens to your note if that worker dies?

Visual job: keep the same photo moving through the app, storage, job queue and worker. Introduce each part when its job becomes necessary. The queue is not just an extra icon.

## Evidence
[Programming languages](https://www.youtube.com/watch?v=U6oBIm4ld5I), [LLMs](https://www.youtube.com/watch?v=_9ooGYuwkik), [reverse engineering](https://www.youtube.com/watch?v=C5DNkss-bm0), [computer vision](https://www.youtube.com/watch?v=pl0EltNU5p0), [system design](https://www.youtube.com/watch?v=wFRy_n271Tg).

Confidence: repeated mechanisms in this sample; no causal evidence about retention, accuracy or the whole channel's history. Source claims and ASR names still need verification when reused as facts.
