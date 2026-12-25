<!-- Picasso’s Blue Period from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/36_picasso_blue.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Picasso’s Blue Period

> Source: Migration Test D (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/36_picasso_blue.js`.

Filename during testing: `scenes/r5_bluepicasso.js`, approximately 24ms per frame.

**Pipeline**: Flat blue monochrome underpainting (wall, floor, night sea and moon outside the window) → repaint with broad, dry strokes, then blur 7px and overlay at 80% → extremely faint dry-brush filaments → copy the window frame back unchanged, add small strokes → table on a separate layer → thick environmental outlines (no jitter) → waves, fragmented moonlight reflections, clouds → characters (elongated overall) → small character strokes + cool-light gradient → visibleLines thick outlines → shawl fold lines → slow steam → canvas texture + cool, dark vignette.

**Key Parameters**
- Palette: #132240 / #1d3866 / #2d5a94 / #6b8fb6 / #b6c8d8 / blue-gray #3b6878, strictly monochrome.
- Distinguish the orange-and-white cat through value: orange = medium blue #4f719a, tabby markings #273f66, white = pale blue #b6c8d8. Blonde hair = the lightest blue-gray #cbd8e0, skin #90a9be; hair must be one value step lighter than skin to read as "blonde".
- Wall strokes: cell34, len110, w34, jitter 4, vertical ±0.5·noise(0.003); palette mixBase 0.8; then blur 7px and overlay at α0.8. Floor strokes use the same parameters, horizontally.
- Dry-brush filaments: 900 strokes, α0.07, length 30–90.
- Elongation: girl `DOMMatrix().translate(1240,932).scale(0.84,1.12)`, pivoting at the soles of her feet; cat scale(0.82,1.14), pivoting at (540,905). Use the same matrix in three places: Path2D.addPath, offscreen setTransform, and setTransform inside the visibleLines callback.
- Shawl: drape down from forehead/headTop, past nape and back, ending at waist+70, color #6b8fb6, fold lines rgba(20,40,80,.6) 4px. Long fingers: 3 slender ellipses 22×4.5 around the cup.
- Outlines: Prussian blue #0c1830, 5px, no line boil. Blue Period outlines are assured; they should not jitter.
- Slowness: breathing sin(1.8t)·0.026 (approximately 2 times the amplitude and 0.45 times the frequency of the shared choreography); raise the cup over 1.25s (the shared choreography uses 0.9s); steam rises at 0.5 times normal time.

**Motif Animation**: Waves outside the window move horizontally (closer waves move faster, speed 20 + 0.25·(y − 400)), 14 flickering moonlight reflections, one long pale cloud crossing the moon, slow breathing (person and cat), cup lifting, steam. Moving area 3.2%.

**Pitfalls**
- The first version retained a little ochre in the cat and hair (intended as a reference to *The Old Guitarist*), but independent review judged that it broke the monochrome scheme. The Blue Period should be entirely blue; distinguish elements through value.
- cell16, len40, w14 vertical strokes across the wall read as "rain/blanket"—Impressionism, not the Blue Period. Strokes need to be broad, long, and low-contrast, then blurred with another layer.
- Densely packed round ends on broad strokes formed "rows of heads" (see ②, item 11). A 7px blur suppressed this; the proper fix is to add a cap parameter to strokes.
- Excluding the table area from broad strokes with a rectangular mask leaves a flat-painted rectangular patch on the floor. Paint the table on a separate layer after the strokes; do not cut a hole in the strokes.