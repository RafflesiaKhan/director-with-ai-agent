<!-- Munch’s The Scream Expressionism from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/19_munch.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Munch’s The Scream Expressionism

> Source: Transfer Test A (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/19_munch.js`.

The filename during testing was `scenes/03_munch.js` (about 160 lines). In the final version, the median difference between adjacent frames was 2.27%, with roughly 90–140ms per frame on the JS side.

**Flow-line renderer `flowLines` (new)**
- Seeds: a jittered 24px grid, about 3600 seeds. Determine the region for each seed (sky, fjord, mountain, wall, floor).
- Integrate along a “direction field that twists over time,” with parameters [steps, step, width, α] for each region:
  - Final version: sky [32,7,10,.78], fjord [26,6,9,.78], wall [42,7,13,.5], floor [32,8,12,.55], with an additional random 0–8 steps per stroke.
  - Each stroke travels 200–300px.
  - Iteration history: the second version used [26,6,7,.85], but an independent review still judged it “Van Gogh at first glance,” so the strokes had to be lengthened, widened, and made less opaque.
- Stop upon leaving the region, keeping region boundaries clean.
- **No outlines; translucent colour layering**: Munch uses thin paint and long strokes. The first version copied Van Gogh’s “dark outlines,” turning the wall into short, segmented caterpillar strokes that instantly read as Van Gogh. It only looked right after removing the outlines and increasing the steps from 10 to 26.
- First lay down a flat base in the same colour family (the wall transitions from `#a8401e` to `#5a1a14`), so the gaps between strokes reveal a matching colour, not black.

**Direction field**
- Sky: `0.55·sin(x·.011 + y·.018 − 2.4t)`;
- Fjord: tangents around (620,470);
- Wall: vertical with a ±0.5 sinusoidal twist;
- Floor: pointing toward the vanishing point (1000,640).

**Blood-red sky**
- Assign seeds to colour bands using a “wavy y”: `yy = y + 22·sin(x·.014 − 2.2t)`, with a band width of 28px.
- Cycle through 7 colours: `#e2541c #f08a24 #f4c03a #c8301e #e8743a #f6a63a #b82a1e`.
- The bands themselves also twist, creating the sense that “the sky is flowing.”

**The whole world is flowing**
Finally, shift the entire image row by row by `9·sin(y·.012 + 4.2t) + 4·sin(y·.031 − 6t)`, then column by column by `6·sin(x·.009 − 3.6t)`, with a band width of 4px, using `KIT.warpRows / warpCols`. The person, cat, and table all sway together, which is much cheaper than drawing individually swaying lines.

**Motifs**
- Through the window: diagonal bridge-deck lines, three railing bars (twisting with the world), and two distant figures wearing hats.
- The screamer: a skull-like face, both hands pressed to the cheeks, a mouth opening and closing with `7+2sin(9t)`, and a body swaying with `sin(3.2t)·0.12`.
- The table and chair legs are jittering wavy lines.
- Young woman: an 1890s Norwegian dark long dress＋white collar, yellow-green facial shadows (`rgba(120,150,70,.4)` with blur 8), and 9 long locks of blonde hair animated with a travelling wave `sin(9q − 7t)`.
- The cat’s mouth is slightly open, as if infected by the scream from off-screen.

**Corner label**: Render the text offscreen, then apply a sinusoidal row warp. Do not use comic-style handwriting fonts such as Kalam (reviewers said it broke the mood); use IMFellEnglish instead.

**Pitfalls**
- After warping the entire image by rows and columns, dark gaps appear along the left and right edges. A margin parameter was added to `KIT.warpRows/warpCols`: stretch each row by an extra 2×margin pixels; margin must be greater than or equal to the maximum displacement.
- In line-art mode, torso lines cut through the arm raising the glass. Draw `KIT.nearArm` over them again (see ②-16).