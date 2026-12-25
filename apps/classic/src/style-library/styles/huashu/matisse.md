<!-- Matisse’s 1947 Jazz Paper Cutouts from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/30_matisse.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Matisse’s 1947 Jazz Paper Cutouts

> Source: Migration Test C (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/30_matisse.js`.

Filename during testing: `scenes/k4_matisse.js` (167 lines). Approximately 25ms per frame, frame difference 9.3%.

**Composition**: Wall = the two-blue checkerboard of *Polynesia* (`#1d4fb8 / #4f95dc`, each square a 240×236 paper cutout), window = *Icarus* (cobalt-blue background, black human silhouette, red heart, yellow stars), floor = emerald green `#1f9a5a` with a black baseboard, tabletop in black cut paper, chair in yellow cut paper.

**Techniques**
1. **Scissor-cut polylines `cut(pts)`**: Sample a point every 14–24px along the contour, add ±2–2.5px of seeded jitter, and connect the points with straight lines. Apply this to all self-generated shapes.
2. **Seaweed (key)**: One tapered stem plus 2×lobes **round-ended capsule fingers**, alternating left and right. Finger angle `±(1.05−0.55u)`, length `width·(1−0.45u)`, width `width·(0.34−0.12u)`. Use `addPath` to combine all subpaths into a single Path2D, then fill once with nonzero to produce a union; calculate the shadow only once as well. **Do not “modulate width along a spine”**: the first version did this and produced caterpillars and Z-shaped lightning bolts.
3. **Hand-cut edges for the RIG character**: RIG does not expose point lists, so apply pixel displacement to the entire character layer. The static displacement field is `fbm(0.028x, 0.028y, 2)·9`, with separate fields for dx and dy; process only bbox (330,470)-(1600,980), approximately 15ms.
4. **Paper shadows**: shadow offset (5,6), blur 4, `rgba(10,20,40,.3)`, suggesting paper pinned to the wall.
5. **Gouache brush marks**: Cache 2600 elongated brush marks (60–300px, width 6–22, half black and half white, α .04–.13, tilt −0.25rad), applied across the whole image using `overlay`.

**Motif animation**:
- Seaweed sways around its base like paper, `sin(2.8t+φ)·0.13`, with curling edges breathing through `scaleX 0.93–1.0`.
- Icarus: 7 irregular yellow stars rotate and twinkle (scale `.82+.22sin(7t+1.9k)`); the black human silhouette floats up and down; the red heart pulses (`1+.18·max(0,sin 9t)`).
- Two white birds flap their wings (scaleY `.55+.45cos 13t`).
- A piece of pink paper tumbles down (scaleX=cos 6t).
- Steam consists of two small white paper cutouts.

**Character**: Matisse’s *The Romanian Blouse*. White blouse with wide sleeves, a cobalt-blue embroidered strip down the front (alternating small red and yellow triangles), red/blue embroidered bands on the sleeves that rotate with the arms (clipped inside upperArm), a long red skirt + black waistband, and blonde hair made of 5 curled paper-cutout clusters. Facial features use only paper scraps: black almond eyes, a red lip triangle, and pink cheek discs.
**Pitfalls**: In the first version, the falling paper’s trajectory crossed the girl’s face; move it to the left wall. Place a white paper cutout behind the counter, otherwise the black text is illegible against the cobalt blue.

---