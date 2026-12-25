<!-- 1985 8-bit Pixel Game from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/14_8bit.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# 1985 8-bit Pixel Game

## Pipeline
1. **Draw the entire image on a 240×135 low-resolution canvas** (1 low-resolution pixel = 8 screen pixels; the measured pixel blocks in the original footage are exactly 8px), then enlarge 8 times in a single `drawImage` call with `imageSmoothingEnabled=false`.
2. **Draw the background pixel by pixel with `fillRect`** (cache as `8b_bg`): cross-pattern wall = 3×3 crosses on a 6px grid, with alternating rows offset by 3px; wooden floorboards at y=106–113, with a black seam every 24px; bricks 16×6＋1px mortar gaps, alternating rows offset by 8, with a one-pixel beige highlight (`#fbe2a6`) along the top and left edges. Use 3 shades of blue for the sky in the window (`#0856ef / #47c4f8 / #aae9fb`), with `(x+y)%2` checkerboard dithering in bands of ±0.05 around the boundaries—this is the only way to make gradients on the NES.
3. **Characters = scale RIG paths down to low resolution and fill → spriteize**: put each part on a separate layer (far arm / body and legs / hair / face / bangs / near arm; cat body / cat head). For each layer:
   - `getImageData` → make alpha < 110 fully transparent (remove antialiasing) → quantize the rest to the 14-color character palette (nearest color);
   - Add a 1px black outline around the silhouette (paint a transparent pixel black if any of its 4 neighbors is opaque).
   **Outlining each layer separately is essential**: outlining the combined silhouette just once makes the hair/face/arms merge into a blob; outlining each part separately creates the internal contours of NES sprites.
4. **Draw all facial features pixel by pixel** (eyes: 1×2 black＋eyebrows; cat eyes: 2×2 black＋1 white highlight at the upper left; pink nose: 1px; blush: 2×1), positioned using RIG anchors `/8`, rounded to integers.
5. **Do not use RIG.drawCup for the mug**: an AA path becomes blurry when scaled down to 6px wide. Instead, draw a 6×5 white cup＋two red stripes＋a 3px handle directly at low resolution, following `G.cup`.
6. **Draw the HUD at full resolution**: `PressStart2P` 48px (1 font pixel = 6 screen pixels; 64px is too wide and makes WORLD 1-1 collide with the apple icon), with an 8px black drop shadow; the cat head/heart/apple icons are string bitmaps, with each cell 8×8.

## Jeans
RIG.girl wears a long skirt. For the 8-bit version, draw blue trousers using two `RIG.taper` segments (hip `G.hipSeat`→knee (1222,724)→ankle (1214,872), widths 92/76/56), with the far leg one shade darker, `#0838a8`, offset 26px behind; white sneakers＋one red stripe.

## Short Loops (the shot holds for only about 0.23s ≈ 11 visible frames; use stepped animation throughout)
- Cat tail: 15fps four-pose loop `[-0.55, 0, 0.55, 0]` (the tail parameter of RIG.cat), like alternating between a few drawings in pixel animation.
- HUD heart flash: during lt 0.16–0.23 (≈ 630 frames), switch every 2 frames: filled hearts turn white, empty hearts become solid red.
- Potted plant shake: within the same window, offset the leaves by whole pixels `[0,1,0,-1]`.
- Coin pops out of the question block: during lt 0.06–0.22, rise 9px and fall back along a half-sine curve.
- Clouds outside the window move left 1px every 2 frames; pixel steam uses three columns of 1×2 dots, moving up 1px per frame at 30fps, looping every 6px.

## Pitfalls Encountered
- The top of the RIG cat's head reaches y≈535 and overlaps the windowsill (the window extends to y=590). This is the shared rig's position and was not moved; the 8-bit black outline makes the overlap more noticeable, but the transition depends on the standard composition, so keep it.
- `spriteize` reads non-premultiplied RGBA; do not divide by alpha again.
- Performance: warm frames 2.5–6ms, cold start 11ms.