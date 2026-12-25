<!-- Seurat Pointillism from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/29_seurat.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Seurat Pointillism

> Source: Migration Test C (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then ported to `scripts/engine/scenes/29_seurat.js`.

Filename during testing: `scenes/k3_seurat.js` (136 lines). Approximately 100ms per frame, frame difference 7.4% (静穆—serene and still; mean difference between adjacent frames 0.45).

**Renderer (key component; can be extracted into paint.js)**
1. Paint a flat-color base of the entire image, including the character (~3ms per frame). Lay down a version of the base with `blur(4px) saturate(.85) brightness(1.06)` underneath as the ground color; it shows through the gaps between dots.
2. **Fixed hexagonal grid, equal-sized dots**: pitch 10, row spacing 8.66, r 4.5, with ±1.2px of static jitter per dot. Approximately 24,000 dots. Batch the dots by color into 21 Path2D objects, filling only once per color.
3. **Color selection for optical mixing**: a 21-color solid palette.
   - 14 saturated colors: `#1a2058 #2a3a9a #3f6fd0 #6aaee6 #1f6a52 #2f9a5a #a8c83a #f2cf3a #f08a2a #e0432a #c0306a #7a4aa8 #f8f4e8 #e8b48a`
   - 7 pale colors (Seurat’s “colors mixed with white”): `#f6e49a #f6c48a #cfe08a #b0cff0 #f2b8c8 #c99a4a #9a7ac8`
   - For every pair (i,j), **project** the target color onto the line segment Pj→Pi to obtain a continuous proportion w, clamped to [.2,.8]. Add `0.004·|Pi−Pj|²` to the distance to penalize pairs that are too far apart, avoiding mixtures of black and white dots to produce gray. Choose the pair with the smallest distance; each dot uses `hash(i,j) < w` to decide between Pi and Pj.
   - Cache the results in a Map using 15bit quantized colors as keys.
4. **Add ±20 hash jitter to the target color before color selection** (R+dj, G+0.8dj, B−0.6dj). This turns the boundaries where color pairs switch into interleaved dots, preventing vertical color bands.
5. **Complementary-color dots**: replace 8% of dots with contrasting colors (blue↔orange, green↔red-violet, yellow↔violet…21 mappings in total). **Light bleed**: compare with the point 14px down and to the right; when the brightness difference is >45, there is a 45% chance of placing a white dot on the bright side and a dark blue dot on the dark side.
6. **Seurat’s own painted border**: a 28px dark blue band around all four sides, also processed through the pointillist renderer, so orange complementary-color dots appear in the band.

**Motif animation**:
- The Seine through the window: drifting sailboats (40px/s), a steamboat emitting smoke, and the silhouette of a lady with a parasol＋a small monkey.
- Re-roll the hash for dots on the river at 6fps＝shimmering water.
- An orange-red butterfly flies around above the table indoors (`sin(2.6t)·120`), with wingbeats `|sin(20t)|`.
- At 6fps, switch 7% of dots to their paired color to convey light trembling between dots. The first version used 4fps/3%, which an independent review judged “essentially a freeze-frame” (mean difference between adjacent frames 0.1–0.2); changing to 6fps/7% raised it to 0.45.

**Character**: an 1880s dark blue-violet long dress＋a bustle (a curved shape in the `back` hook)＋a white high collar＋orange buttons＋a small round hat with a red feather. A closed red parasol rests against the chair back.
**Pitfalls** (both at the renderer level)
- Favoring a single solid color (with the added penalty term) can split a gradient wall into several vertical color bands.
- After changing the proportion to a continuous value, paired colors still switch by entire columns at boundaries, producing bands. The target-color jitter in step 4 is needed to resolve this.
- The first palette had no pale colors, so bright walls broke down into white＋skin tones＋scattered blue dots, resembling snow-like noise.

---