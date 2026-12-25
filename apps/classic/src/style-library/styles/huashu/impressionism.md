<!-- Impressionism (Monet) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/08_impressionism.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Impressionism (Monet)

65–76ms per frame (median 69ms). The main cost is two full-screen P.strokes passes plus one character brushstroke pass.

## Pipeline (Following the 09_postimp Benchmark)
1. Flat-color base `impBase`, redrawn every frame because the poppies, clouds, bouquet, potted plant, and curtains are all moving:
   - Pink-lavender wall (#d8bede→#f0c8cc→#f2c4d4), with a warm yellow sunlight radial gradient of r=900 overlaid in the upper right.
   - Garden outside the window: sky, woods, red-roofed house, lawn, 70 poppies (stem bases stay fixed; flower heads sway horizontally by `sin(t·3.2+ph+x·.02)·(6+r·.6)`), a woman with a parasol and a child (a tribute to *Poppy Field*), and flower beds.
   - White window frame, pale lavender curtains, *Impression, Sunrise* on the wall, round table with a white-lavender tablecloth, vase, teapot, and potted plant on the right (the entire foliage cluster sways by `sin(t·1.9)·8`).
2. Repaint with brushstrokes, in **two passes**:
   - Main scene: cell 11, len 20, width 7, outline 0, jitterCol 26; use a mask to exclude the window view and the small painting on the wall.
   - Window view and *Sunrise*: cell 6, len 11, width 4.5; paint only inside the mask.
   - The first version used only one coarse-brush pass, which blurred away the house and woman with a parasol outside the window, while diagonal strokes smeared *Sunrise* into an indistinct patch. Splitting this into two passes and switching *Sunrise* to horizontal water-ripple strokes made everything recognizable.
   - First fill the canvas with #f2e6ee so the light base shows through the gaps between strokes.
3. Direction field: wall strokes slope toward the upper right (−0.95 radians in the sunlight area, −0.55 elsewhere, plus ±0.55 noise); floor strokes are nearly horizontal; curtains and tablecloth are vertical; the potted plant radiates outward from the pot opening; the sky in the window is horizontal.
4. Regional palettes `P.swatch` (mixBase 0.3–0.45): 9 pink-lavender-yellow colors for the wall; 7 creamy yellows for the sunlit wall; 7 rose-orange-purple colors for the floor; separate sets for sky, grass green, pale lavender curtains, and blue-lavender tablecloth. Detect the white window frame with `col > (240,236,225)` and mix white back in; otherwise it gets painted in wall colors and disappears. Return null for poppy red to preserve the original base color.
5. Characters: first lay in flat colors using the fill mode of `RIG.drawCat` / `RIG.drawGirl`, then run one P.strokes pass (cell 7, len 13) on the character layer using `source-atop`, so strokes appear only inside the characters. Sample four colors for the white dress: white, pale lavender, and creamy yellow. Afterward, add only the facial features with fine pale lavender lines; Impressionism uses no outlines.
   - The straw hat, blue ribbon, and waist sash tails all flutter.
   - `pal.line` must be set to the golden hair color: parts such as drawGirl's locks and lid still use pal.line for linework even when lw=0, so the default dark blue leaves dark streaks beside the face. The same applies to the cat: set `line`/`whisker`.

## Motif Animation
- **Sunlight patches flicker and pulse**: 26 patches (6 on the tabletop, 20 on the floor). Each patch has intensity `0.5+0.5·sin(t·sp+ph)·sin(t·sp·0.53+2ph)`, then is clipped with clamp, producing an irregular rhythm of brightening and dimming. Patches drift slowly sideways by ±10px. Each patch consists of 40 short bright yellow-white strokes, with seeds changed at 8fps for a boiling effect. The first version used screen compositing at α0.75 and was almost invisible against the pink base; switching to source-over at α0.95 made it bright enough.
- The sunlit wall area has 60 diagonal bright strokes, with seeds changed at 6fps for flickering.
- Cat-fur glints: 60 candidate points, restricted with `isPointInPath` to the left half of the cat's body and head (the lit side), brighten and dim according to `sin(t·7+h·30)`.
- The entire image boils at 8fps; steam is white.

## Performance
Two full-screen brushstroke passes plus one character brushstroke pass take about 69ms. During transitions, the engine must draw both the outgoing and incoming eras simultaneously; 08→09 totals about 69+110ms, exceeding 150ms, but only for the dozen or so transition frames.

## v2 Revisions (Review: Full-Screen Brushstrokes Reshuffle Every 7–8 Frames, Frame Difference 18)
- Fix all brushstroke positions: `boil: 0`. **Fixing the seed alone is not enough**: P.strokes uses a sequential random-number stream, and jitter consumes 3 extra numbers when palette returns null; whether it returns null depends on the base colors. When a poppy sways or the potted plant moves, all subsequent cells have their strokes reshuffled. Wrap with `stable(palette)` so each cell consumes only 1 number and never returns null.
- Do not use alphaMask for character strokes (when the cup-holding pose moves, the skipped cells change, reshuffling the whole layer). Replace it with a custom loop: use `U.hash(i,j)` for each cell's random number. This also brings frame time back down from 115ms to 72ms.
- Let localized movement provide the “life” instead: light patches drift ±44px, with flicker frequencies of 5–11; increase poppy sway amplitude to 10+; move clouds horizontally at 45px/s; sway curtains and the potted plant; rotate strokes on flowers and grass outside the window by ±0.22rad with the wind direction; give the cat a tail swish (×2.2) and head turn (look).
- Frame differences during the stationary segment (480×270, counter masked out, end-of-segment transition frames excluded): v1 mean 4.14, peak 20.5—visible flickering; v2 mean 0.57, peak 1.9. Original footage: 0.77.