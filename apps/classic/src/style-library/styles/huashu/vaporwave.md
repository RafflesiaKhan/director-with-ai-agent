<!-- Vaporwave / Cyber Neon from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/26_vaporwave.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Vaporwave / Cyber Neon

> Source: Migration Test B (implemented by an independent agent that only read the skill, 2026-10-04). The scene code was consolidated and then migrated to `scripts/engine/scenes/26_vaporwave.js`.

Filename during testing: `scenes/c5_vaporwave.js` (about 210 lines). Review red flag: the first version of the top was pink and blended into the pink-toned skin, making the character look unclothed. Changed to a lavender trench coat `#8f7cf6`＋white triangular collar＋cyan zipper line. Median frame time: 49ms; frame difference: 25% (VHS post-processing makes the entire screen move).

**Pipeline**: Draw the entire image onto offscreen S first, then apply VHS post-processing and output to c (the engine draws the counter on the topmost layer, so it is unaffected by chromatic aberration).
1. Wall: dark purple vertical gradient `#0d0322 → #4a0f6a` ＋ magenta radial light at the window and cyan radial light at the sign. A cyan light strip runs along the base of the wall.
2. **`glowLine(c, col, w, blur)`**: Stroke the same path first with a thick glow using shadowBlur, then with a 2–3px near-white core line to create a neon tube.
3. Sunset through the window: the sun uses a yellow → orange → magenta vertical gradient, with `destination-out` cutting 7 horizontal slits whose width increases with depth (2 + q²·16). The whole sun moves upward at 0.9/s. The horizon consists of wireframe mountains (magenta glow), with a cyan perspective grid below scrolling toward the viewer and swaying palm silhouettes on either side.
4. Floor: magenta perspective grid, vanishing point (960,600), horizontal lines `y = 600 + 520/d`, d = k + 1 − phase (phase = 1.3t mod 1), with thicker lines nearer the viewer.
5. **Draw the neon sign “カフェ” tubes manually with polylines** (no font dependency): each kana uses 1–3 strokes in (u,v) unit coordinates. Each character flickers according to a per-frame hash: `hash(floor(30t), k) < 0.07` switches it off; “フ” has an additional 22% chance of switching off when `f mod 17 < 5`. Draw unlit tubes in dark purple.
6. Win95 dialog TEA.EXE: gray body, navy-blue gradient title bar, `3 + 14lt` progress blocks, percentage `18 + 70lt`. A marble bust sits on the table (22-point profile silhouette, purple-gray gradient＋vein lines＋pink rim light＋sunglasses gag).
7. Character: pink sweater, cyan long pleated skirt, blonde hair＋pink hair tie. Glowing outline: “pink on the side facing the window, cyan on the opposite side.” Stroke the same set of paths twice, clipped to the left and right halves of the screen respectively.

**VHS Post-Processing `vhs(c, S, t, lt)`**
- RGB separation: for each channel, draw S onto a temporary canvas and use `multiply` with the solid color `#ff0000/#00ff00/#0000ff` to extract that channel, then composite the channels with offsets onto a black background using `lighter`. Offset: 3 + 1.5sin(7t), occasionally (hash<0.12) +6.
- Tracking noise band: 70px high, scrolling downward at `(520lt + 200) mod (H+160)`. Within the band, apply a horizontal displacement of `±30·sin(πy/bh)` every 6px, and overlay 90 white-gray noise lines.
- Scanlines: 4×4 tile pattern (row 0 α 0.28, row 2 α 0.12). OSD: PressStart2P “PLAY”＋manually drawn ▶ (the font lacks this glyph), blinking every 16 frames; date at bottom left, with timecode advancing according to lt.

**Palette**: magenta `#ff4fd8`, hot pink `#ff2f8f`, cyan `#3ff6ff`, deep purple `#12052a / #2a0b4a`, sun yellow `#ffd84a`, orange `#ff8a3a`.

**Pitfalls**
- Full-width “ＶＡＰＯＲＷＡＶＥ”, ▶, and Japanese glyphs are all missing from `lib/fonts`, causing silent fallback to system fonts. Change labels to half-width characters＋letter spacing 7, and draw ▶ and kana manually.
- Character outlines use individual part paths, so the waistline and the boundaries between the arms and torso also glow. This is acceptable for neon line art, but for a pure outer contour, first draw the silhouette onto an offscreen canvas, then outline its edges.

---