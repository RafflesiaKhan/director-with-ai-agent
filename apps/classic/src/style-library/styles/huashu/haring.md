<!-- Keith Haring Pop Art from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/31_haring.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Keith Haring Pop Art

> Source: Migration Test C (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/31_haring.js`.

Experimental filename: `scenes/k5_haring.js` (109 lines). Approximately 4ms per frame, frame difference 11.5%.

**Techniques**
- Solid-colour background: yellow wall `#ffd51c`, green ground `#16a54a`, 14px black horizon line.
- Everything uses 13px round-capped black lines＋flat fills, using `X.girl / X.cat` to “fill→stroke” each component.
- **Dancing figures**: use capsules from the corrected `X.limb` to make 7 limb segments＋a round head; **first stroke everything in 2×LW black, then fill everything together** to produce a unified silhouette outline. 4 poses (local key points, origin at the soles), **hard cuts at 8fps, no interpolation**—that is how Haring's figures dance; add motion arcs beside the hands.
- **Radiating motion lines**: n short straight lines on an ellipse around each object (length 22–34, line width 7–9), changing angles at 8fps. Used on the cat, girl's head, cup, teapot, heart, and right-hand figure.
- **Everything moves to the beat**: `bounce=|sin(t·128/60·π)|^0.6`. Girl dy=−12·bb; cat offset by half a beat. The table squashes and stretches around a pivot at the feet (sy 1−0.07(1−bb), sx 1+0.05(1−bb)), with bending legs; teapot jumps 26px; window frame rocks ±0.025rad; the horizontal “jump” lines on the ground change length with the beat.

**Motif animation**:
- Radiant baby in the window: a white unified silhouette, alternating between two crawling frames; 14 rays, alternating long and short at 8fps.
- 3 dancing figures on the wall (red/blue/pink, with different phases, one mirrored).
- A red heart above the table, pulsing with radiating lines.

**Character**: A 1980s New York girl. Oversized red sweater (one ribbing line at the hem), denim-blue long skirt, white high-top sneakers. Only one eye dot and a red lip line remain on the face (Haring's figures originally had no facial features; these are retained for recognisability). The thick black rings at her ears look like Walkman headphones, fitting the era perfectly.
**Pitfalls**: The reversed end caps of `RIG.limb` leave holes at the joints under thick strokes (see ②-1). The window crossbar must be drawn beneath the baby. RIG's hairLines are thin lines, violating Haring's “uniform line weight”; they also cross the face when she tilts her head back to drink tea, so they were removed.

---