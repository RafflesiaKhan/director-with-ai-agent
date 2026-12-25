<!-- Pompeian Mosaic from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/04_roman.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Pompeian Mosaic

File: `scenes/04_roman.js` (about 330 lines). Final self-check: warm max 17ms / mean 13ms (1920×1080), init 206ms (once at boot), 17,871 stones, of which 13,067 are resampled for color every frame in dynamic regions. Determinism passed.

## Core Idea: Calculate the Layout Once, Let Color Flow Through the Stones Every Frame

A mosaic animation should look like this: the stones themselves stay fixed to the wall; what moves is the color flowing from one stone to another. The renderer is therefore split into two halves.

1. **init (`build()`, 206ms)**: Calculate each stone’s position, size, orientation, pixel ownership, and bevel shading, then store them as `ID` (Int32, the stone number for each pixel, with -1 indicating mortar) and `SH` (Uint8, per-pixel shading, 128=1.0).
2. **Each frame**: Redraw the flat-color underpainting, call `getImageData` once, sample the color at the center of each dynamic stone (adding each stone’s fixed color jitter), then fill the dynamic rectangles pixel by pixel with `color×shading>>7`. Finally, use `putImageData` to write to a dedicated offscreen canvas, then `drawImage` to composite it onto `c`.
   - Pitfall: **Do not call `putImageData` directly on `c`**, because it ignores the engine’s punch zoom and transition clipping. Write to an offscreen canvas first, then use `drawImage`.
   - Only about 1 million pixels are processed per frame (4 border strips, the picture interior, the girl, and the cat), taking about 5ms in a JS loop. All offscreen contexts use `{willReadFrequently:true}` to make `getImageData` fast.

## Stone Layout (andamento: Following Contours)

Simplified from the approach in Hausner 2001, “Simulating Decorative Mosaics.”

- **Structure map**: The static underpainting plus the cat and girl at frame 0 (excluding the moving near-side arm), downsampled to 960×540. Mark an edge wherever the sum of RGB differences between adjacent pixels exceeds 34, and also include the border-strip boundaries from the category map.
- **Distance field**: Use the Felzenszwalb–Huttenlocher exact Euclidean distance transform (two passes of one-dimensional lower envelopes), taking about 20ms at half resolution.
- **Trace contours to place stones**: Candidate pixels satisfy |d−(k+½)s|<1.5, k<the category’s contour count: in other words, bands along distance-field isolines. Starting from an unvisited candidate, traverse the 8-neighborhood, prioritizing the candidate “most aligned with the previous direction” (with 0.6/0.4 direction smoothing). Place a stone when the distance from the previous stone is ≥s. Orient the stone along the tangent to the distance-field gradient. A spatial hash ensures that any two stones are separated by ≥0.8×average size.
- **Fill gaps with regular rows**: Lay a staggered brick grid over each category, offsetting alternate rows by half a stone (row jitter ±5%, column jitter ±9%). Use 0.86 for the minimum-spacing check, placing a stone wherever it fits. This fills gaps both between contour rows and along medial axes.
  - Pitfall: Initially, grid placement was allowed only where “distance ≥K×s.” This left narrow shapes (the cat’s tail, 26px wide) without a single stone, exposing mortar along the entire tail. Relying only on minimum spacing solved it.
- **Lay out border strips separately**: Each edge has 11 rows in its own local coordinates, with 7.6px stones and randomized widths along the edge between 0.86–1.14; the four corners are 11×11 square grids.

| Category | Stone side length px | Contour rows | Color jitter |
|---|---|---|---|
| Wall | 12 | 1, then regular rows | ±8%, with 7% of stones darkened an extra 12% |
| Halo (white edging around people/cat/objects) | 11 | 9 (the entire halo follows contours) | ±5% |
| Girl’s body / objects | 10 | All along contours | ±5% |
| Girl’s face, cat’s head | 6 | All | ±4% |
| Hair | 8 | All | ±5% |
| Inside volcano picture | 9 | 2 | ±6% |
| Outer border strips | 7.6 | Rows along the edges | ±5% |
| Text | 7 | All | ±5% |
| Ground strip | 13 | 1 | ±6.5% |

In addition to the jitter in the table, each stone receives additive grayscale jitter of ±7. 9% of stones lean warm (+12,+4,−8), and 7% lean cool (−6,0,+9).

## Stone Shapes and Mortar: Weighted L∞ Voronoi

- Each stone is a rotated square. Its four half-side lengths are independently set to `s/2×(1.08–1.28)`, with an additional rotation jitter of ±0.06rad. The distance from a pixel to stone k is defined as `D=max(|u|/h±, |v|/h±)`, where (u,v) is the pixel’s position in that stone’s local coordinates.
- During rasterization, record the smallest D1, second-smallest D2, and corresponding stone number for each pixel. The work covers each stone’s bounding box of 1.5h.
- **Mortar**: Pixels satisfying `D1>1`, or `(D2−D1)·h/2 < g` (g = clamp(0.1s, 0.75, 1.25)px), count as mortar: they lie near the bisector between two stones. This produces joints about 1.5–2.5px wide, with neighboring stones “cutting” irregular edges into each other, as if genuinely chiseled.
  - Pitfall: The half-side lengths initially used only `s/2×(0.9–1.1)`, making stones smaller than their spacing. Mortar occupied about 40% of the area, and the layout looked sparse. Making the stones 8–28% larger than half the spacing and letting the bisectors cut them produces a dense fit. This is crucial to the texture.
- **Bevel shading**: Within 2.2px of an edge, brighten or darken by ±16% according to the dot product of the outward normal and light direction (−0.6,−0.8) (bright upper left, dark lower right). Add a doming term of `−5%·D1²` and ±3% pixel grain.
- Mortar color: `rgb(112,103,92)` ±8 noise.

## Flat-Color Underpainting and Palette

- Wall `#e4ddcd`, halo `#f5f1e8` (outline every person and object with a 44–50px halo, which the stones follow to form white edging), outline `#46322a`, outline width 8px (8px on the face, so stones can form rows).
- Picture frame: red `#a8322a`, followed inward by a dark red `#7c221d` line, a gold `#d0a23c` line, and a dark line.
- Volcano: three faces in light `#7c84b8`, medium `#4e5796`, and dark `#2f3672`; sky `#9ec0d8`→`#d3e3e4`; slopes `#6f9341`/`#92b254`; ground `#cba344`; cypresses `#2b5a2f`; lava `#d64a22`/`#f2952c`.
- Girl: stola `#efe7d5`, with two red `#a8322a` stripes at the hem; red shawl divided into three pieces (diagonally behind her back, one strip across her lap, and a front section hanging down), fold lines `#7c221d`, with a gold brooch; the short sleeve opening is made by clipping a circle centered on the shoulder, radius 62, within the upper arm, then adding red edging; blond hair `#dcaa42`, layered lines `#9c6c1c`, spiral bun behind the head; the red headband uses cubic Béziers and rotates with the head’s tilt. Eyes are drawn as 10×6 white shapes plus a dark circle of radius 5.5, so they resolve neatly into “one white, one dark” pair of 6px stones.
- Cat: orange `#dc8530`, darkened back `#c06a24`, stripes `#9c4818`, white `#f7f2e8`, large yellow eyes `#e9c22c` (radius eyeR×1.65), red collar `#b02a22` with a gold pendant. The body uses `RIG.smooth(K.bodyPts)` to produce a smooth pear shape, replacing the original polygon. Tail rings are drawn with dashed lines using `setLineDash([9,13])`.
- “CAVE CATTVM”: **Custom monospaced, heavy-stroke letters** (C uses an elliptical arc; A, V, E, T, M use polylines), with 14px strokes, 60px letter height, and 16 letter spacing, scaled horizontally to 600px wide.
  - Pitfall: Calling fillText directly with Cinzel-700 caused thin horizontal strokes to break under 7–9px stones (E became F, A lost its crossbar), while tight letter spacing made letters merge. After three iterations, the conclusion was: “Mosaic lettering = monospaced heavy strokes, each stroke about 2 stones wide.”

## Motif Animation (This Segment lt 0–0.94s, Drawn Through 1.29s During the T04 Transition)

- **Wave borders flow clockwise on all four sides**: Use `setTransform` to switch each edge to local coordinates (u clockwise, v from outside inward), then draw the same Vitruvian scroll: starting from the inner black band, spiral r contracts from 24 to 5 over 2.25 turns, with line width 13 and period 81px. Phase is `42·lt + 81·easeInOut((lt−0.485)/0.365)`: constant drift throughout, plus one extra cycle during frames 226–248 of the original footage. The stones stay in place, so black and white flow between them—exactly how a mosaic should come alive. Between 0.4→0.9s, 20% of border-strip pixels change.
- **Vesuvius smoking**: The crater is only 70px below the picture frame’s top, so rising smoke quickly gets clipped and disappears (a pitfall in the first version). Instead, drift the entire gray cloud band rightward at 55px/s (period 380px), then add 9 smoke puffs (dark `#3f3c3a`→light `#a29c94`) drifting low and right across the sky, plus 12 sparks (10px squares on parabolic trajectories) and pulsating lava at the crater. 4.4% of pixels inside the picture frame change.
- **Holding the cup**: Timing uses `choreo.cup/sip`. The cup is a gold two-handled kantharos, with white-stone steam above its rim at opacity 1−0.85·cup. The path uses custom `armPose` (see “Review Revisions” at the end).
  - Pitfall: With 15px wall stones, the hand and cup blurred together inside large stones. The arm’s swept area was briefly given separate 8.5px stones, but this became a pale patch when stationary. The final solution was uniform 12px stones across the wall.
- **Cat**: The tail uses `choreo.tail×1.6` (the original amplitude was too small to show movement under 9px stones). When blinking, the eyes become orange stones with a dark line.

## Performance and Dynamic Rectangles

- Dynamic rectangles are calculated at init from the bounding boxes of sampled poses (cup from 0 to 1 in 0.05 steps, sip at 0/0.15; cat tail within ±0.75), expanded by 58px to include halos and steam. Outside these rectangles is the static frame-0 mosaic.
  - Pitfall: Rectangles must be large enough, or stones crossing their boundaries will show half new color and half old color.
- On the full timeline, frames in the Roman segment (including both transitions, with old and new layers drawn together) stay below 40ms, except for cold caches in other eras when first entering a transition.

## What to Know About Self-Checks

- The `selfcheck` “motion difference 0.2↔0.7” is contaminated by the engine’s beat-synced punch zoom. At lt<0.37, the entire image is scaling, producing a reported 68%; that is not motion within the artwork. Measure at 0.4↔0.9 instead (after the punch ends): full image 6.2%, including border strips 20.4%, girl 8.4%, picture frame 4.4%, cat 0.8%.

## Room for Improvement

- When the girl raises the cup to her lips, the hand, cup, and face crowd together and look slightly muddy at the 6–8.5px stone scale.

## Review Revisions (Second Round)

- **Cat**: Anchored at the feet (540,905), scale down to 0.85 with a canvas transform (scaling the category map and dynamic rectangles in sync). The ear tips move down from y≈540 to about 590, and the halo no longer touches the picture frame. Redraw the head as a front-facing Pompeian cat: two large R17 round yellow eyes, black slit pupils, 7px dark eye rims, and an 11px dark head outline. Include the outline in the category map’s 6px small-stone region so the contour can form rows.
- **Cup obscuring the face**: Stop using the rig’s original cup-raising path and use custom `armPose` instead. Move the cup along a quadratic Bézier through “tabletop→forward and up (1150,470)→in front of lips,” ending with the right end of the cup rim touching `G.lips[0]`, at a tilt of 0.15rad (8.6°). The hand supports the cup beneath its foot (offset interpolates from (28,34) to (3,44)); IK uses the same arm lengths 165/122 and elbow direction. The forearm stands upright in front of the chin, leaving the nose, lips, chin, and eyes visible. Increase the face outline to 10px.
- **Patched-wall appearance**: Remove the “arm sweep area 8.5px” category. Use 12px stones uniformly across the wall (also closer to the wall-stone scale in the original footage). The dynamic wall region shares the same layout as its surroundings; only its colors are resampled each frame, leaving no visible boundary.
  - Lesson: Never use a separate stone size in a dynamic region just to capture detail; when stationary, it becomes a patch.
- After revisions: warm max 17.1ms, mean 13.0ms, determinism passed.

## Screening Revisions (Third Round, Items 3 and 4 in the v1 Screening Report)

- **Border does not visibly roll**: It was actually moving on the full timeline (renderFrame), but with the “stationary stones, changing colors only” approach, the scroll moved only 1–3px per frame. Quantized into 7.6px stones, it barely registered in the motion heatmap.
  - Fix: Turn the border into a “conveyor belt.” At init, prebake a stone strip 2106px long (26 periods). The pattern period is 81px, and the stone layout also repeats every 81px: 11 stones per row, each with a randomized width, normalized to total exactly 81px, with jitter reused each period. The entire strip therefore joins seamlessly at any translation phase.
  - Each frame, apply `c.transform(edge-local coordinates)` once for each of the four edges, then clip and call `drawImage(strip, BW−2·81+phase, 0)`. The stones travel clockwise with the pattern. The corner squares remain static.
  - Change phase to `15·lt + 81·easeInOut((lt−0.485)/0.365)`, reducing constant drift from 42 to 15px/s and reserving the main movement for that one cycle during frames 226–248 of the original footage.
  - Motion during the stationary segment (motion.py, 480×270 mean frame difference, frames 222–253): the recreation rises from 1.98 to 4.62; original footage 2.90. At a drift of 42px/s, it was 5.5.
  - Principle: When slow pattern displacement is smaller than the stone size, “color changes only” get swallowed by quantization. Either move the stones with the pattern or make the displacement much larger than the stones.
- **Cup is unreadable**: Remove the cup from the underpainting and replace it with a mosaic insert, `cupSprite`, made of 4.4px small stones. It depicts the two-handled cup enlarged by 1.3: dark outline stones, a gold body (darkened on the right), a bright rim with a dark interior, two handles, and a foot. Each frame, composite the entire insert over the mosaic at the position and tilt given by `armPose`. Replace the steam with two columns of white square stones rising along sine waves (`steamTiles`), with mortar edges. Leave only the cup’s white halo in the underpainting.
  - Principle: Props less than 3 stones wide are unreadable in a fixed layout. Make them “inserts” that move with the hand (emblema-style mosaic inserts).
- **Facial features are unreadable**: Reduce face stones from 6px to 5px. Eye whites 13×7, dark areas 8×7, approximately 3 dark stones plus white; change lips to a red `#a8282a`, 8.5×6 ellipse, approximately 2 stones; eyebrows 6px dark brown. At half-size 1080p, the eyes and mouth are readable.
- After revisions: warm max 20.9ms, p90 17.4ms, mean 13.9ms, determinism passed.