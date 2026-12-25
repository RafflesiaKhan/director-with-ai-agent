<!-- Chinese Xieyi Ink Painting (Bada Shanren / Qi Baishi) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/17_ink.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Chinese Xieyi Ink Painting (Bada Shanren / Qi Baishi)

> Source: Migration Test A (implemented by an independent agent reading only the skill, 2026-10-04). The scene code was consolidated and then migrated to `scripts/engine/scenes/17_ink.js`.

The filename during testing was `scenes/01_ink.js` (313 lines). The frame difference at 0.45↔0.9s was 3.3% (threshold 24), with a median adjacent-frame difference of 0.62% and no static frame pairs.

**Pipeline** (the opposite of benchmark 09: paper is the base; ink is added selectively, not spread across it). Start with `lt += 0.12`, so the first few strokes are already present in frame 0 rather than a blank sheet (review noted that a blank first frame cannot serve as a cover).
Xuan paper (cached) → wash layer: pale-ink distant mountains, vermilion sun → mist bands (horizontally moving blurred paper-coloured ellipses) → a bird darting past → static brushstrokes: window, table, ground line, cached once revealed → bamboo branches (个-shaped leaf clusters) → Qi Baishi shrimp in the hanging scroll → cat: ochre wash＋scorched ink → girl: indigo wash＋fine-line outlines＋garment folds → wisps of steam → seal impression.

**Xuan Paper**
`P.texture('#efe6d0', scale .0025, amt 9, grain 7)`. Overlay 2600 short arcs of paper fibre: half brown at α.05–.13, half light at α.12–.27. Add a radial vignette reaching α.22 at the edges.

**Brush `brush(c, pts, {w, tone, dry, reveal, bristles, head, tail})`**
- First densify the point sequence with Catmull-Rom, then resample at equal 4px arc-length intervals (`KIT.resample`). Without resampling, the frequency of dry-brush gaps varies with stroke length.
- Brush pressure: `prof(q) = smoothstep(0,head,q) · (1−0.7·smoothstep(1−tail,1,q)) · (0.85+0.15·noise)`.
- Wet core: fill the entire stroke with a ribbon, width `w·prof·(1−0.85·dry·q^0.8)`, α of tone×0.72. It becomes thinner toward the end, suggesting the ink is running out.
- Bristles: one **continuous** polyline per bristle, with lateral offsets of ±0.475w·prof. Break the line when noise `noise(k·1.9, i·0.09)` falls below `dry·q^1.2·0.95+0.05`; the exposed paper creates the dry-brush gaps.
- Pitfall: the first version drew bristles as “a separate stroke＋round cap for every short segment,” creating overlapping dark dots at the joins that looked like bamboo nodes or hemp rope. Each bristle must instead use one continuous path with a butt cap.
- Parameters: window frame w14–18, dry .45–.6; tabletop w22; garment folds w4–6, dry .3–.4, tone .78; ground line w5, dry .85, tone .35.

**Wash Layer `washLayer`**
- Draw the shapes on scratch first, then composite them onto the paper using multiply, in two passes.
- Outer bleed: `blur(halo·(0.4+grow))`, α of haloA·grow.
- Body: `blur(blur·(1.6−0.6grow))`.
- grow progresses from 0 to 1 with lt: at the opening, the wash seeps into view from nothing; afterward, the outer bleed continues slowly widening. This creates the effect of “ink spreading through paper.”
- Girl halo 12, α.6; cat halo 9, α.78; distant mountains halo 14.

**Reserved White**
- Cut the cat’s white areas (muzzle, chest, paws) out of the ochre layer using `destination-out`, exposing the paper colour. This feels more like ink painting than painting them white.
- Cut out the girl’s cross-collar inner garment in the same way.
- Fill the face with paper colour, then outline it with 1.8px scorched-ink fine lines.

**Colour**
- Ink `[16,14,12]`, using tone to produce five shades (scorched .9／dense .8／heavy .6／pale .35／clear .15).
- Ochre (cat) `#c47a3c`; indigo (clothing) `#6f8aa0`, wide sleeves `#7d97ab`; gamboge (blonde hair) `rgba(226,170,52,.75)` multiply.
- Rouge red appears in only three places: sash, hairpin bead, and a dab on the lips, using `[190,40,40]`. There are also the vermilion sun `#d8553f` and seal impression `#c4281e`.

**Motif Animation**
- **Opening stroke reveal**: lt 0→0.45, each stroke uses `reveal = ss(d, d+l, lt/0.45)`, appearing in sequence: window, table, bamboo, cat, person.
- Bamboo: segmented pale-ink main branches sway around (835,70) by `sin(2.9t)·0.11`, with greater movement toward the tips. 5 groups of 个-shaped leaves, 3 leaves each (L110, w15), flutter by `sin(7t+g)·0.2`.
- Mist bands: 4 paper-coloured ellipses, blur 14, α.72, moving horizontally at 150–270px/s, intermittently obscuring the distant mountains.
- Bada-style bird: darts past from the right side of the window at 420px/s; its wings are two strokes, flapping about 8 times per second (`sin(52·lt)`).
- Qi Baishi shrimp (two in the hanging scroll, scaled 1.45 times): 6 pale-ink segments＋one scorched-ink stroke down the centre of the carapace, two long and two short antennae animated with travelling waves, long three-segment pincers, body bending by `sin(7t)·0.12`, swimming along a curve.
- Bada-style upturned eyes: the cat’s pupil dots sit at the top of the eye sockets, “turning its eyes heavenward.”
- Seal impression: during lt 0.3–0.4, press down from 1.5 times to 1 times scale, applied with multiply; white-character inscription “白石”.

**Pitfalls**
- Draw static brushstrokes live during their reveal, then cache them once as `ink_static`; otherwise, thousands of bristles must be drawn every frame.
- The bird’s initial path passed through the bamboo foliage and was invisible. Moving it above the mist bands to y≈470 made it readable.
- The washes use multiply and are transparent, so the windowsill’s ink lines showed through the cat’s ears, and the table legs showed through the skirt. Review read this as “incorrect layering.” The fix is to first add a paper-coloured layer inside the silhouettes of the cat and clothing (clip, then drawImage the paper), then apply the wash. This is equivalent to “reserving this area first” on the paper.