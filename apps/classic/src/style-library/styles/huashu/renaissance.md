<!-- High Renaissance (Leonardo da Vinci) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/06_renaissance.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# High Renaissance (Leonardo da Vinci)

Per frame: 16–37ms (median 16ms).

## Pipeline
1. Static layer `ren_static`: first draw the entire room on the original canvas, then draw the whole layer into a cache with `filter: blur(1.3px)`, effectively applying sfumato across the image. Room contents:
   - Walls: P.texture #43321f→#22180e, plus a radial gradient for the window glow, with darkening at the top.
   - Window: a semicircular arched window, with light on the left side of the stone frame and a distant landscape visible through the opening.
   - Floor tiles: a perspective checkerboard. Calculate using true projection: `y = 420 + f·h/Z`, `x = 960 + f·X/Z`, f=1029, h=5.75, with Z starting at 16 and advancing toward the viewer by 1.4 per tile. The first row lands at y=790, followed downward by 825/868/922/989, matching the row spacing in the original footage. Tile colours are #a88c64 and #5c2418, overlaid with a soft-light pool of light and a radial gradient that darkens the perimeter (centred at 760,960).
   - A square table with a white cloth, and ladder-back chairs.
2. Distant landscape (aerial perspective): draw three layers of mountains, becoming bluer and paler with distance (#9fb4b8 → #7d9294), with contours generated using fbm. Then add the lake, river valley (transitioning from grey-green to warm ochre), winding silvery-white river (width increasing from 3 to 16px from far to near), cypresses and round-canopied trees, and a stone bridge.
3. Draw each frame in this order: shimmering river highlights (24 points of light moving downstream and flickering) → birds → ornithopter (all three clipped to the window opening) → character layer → light shaft and floating dust → overlay.
4. Overlay `ren_over` (cached, then applied with a single drawImage):
   - Vignette: α0.3 at 0.55, α0.8 at the edges.
   - Yellow glaze: α0.07.
   - Canvas weave: one line every 3px.
   - Oil-paint brushstroke texture: 9000 strokes, α0.022/0.028, line width 5–10, random directions.
   - Craquelure: use P.craquelure at α0.32; then turn it into white lines with `brightness(0) invert(1)`, offset by 1px, and overlay once at α0.16 using `lighter` to simulate the bright edges of lifting paint.

## Sfumato
Draw the characters into the offscreen layer `renChars` first, processing only the (320,180,1200,780) region. Composite back onto the main image in two passes: first at full opacity with `blur(2.6px)`, then overlay a sharp version at α0.38. This keeps the edges soft while leaving facial features recognisable. Characters have no outlines; all volume comes from gradients:
- Dress folds: lit folds rgba(200,70,60,.3), shadowed folds rgba(40,0,0,.45).
- Velvet sleeves: draw a band of light in rgba(170,200,140,.45) along the skeletal direction.
- Face: a gradient lit from the left, plus eye-socket shadows.

## Motif Animation
- Ornithopter: flies from x=470 to 740 over 0–1.35s, while bobbing vertically and pitching slightly. The two bat wings flap according to `up = 0.5+0.5·sin(t·12+phase)`, with wingtips ranging from −118 to +24px. Scale the far wing to 0.78, darken its colour, and offset its phase by 0.5. Wing construction: leading-edge spar＋6 radiating ribs＋a membrane with a scalloped trailing edge; the tail rudder also sways. The first version was a flat “paper aeroplane” that did not read as Leonardo's ornithopter; it only became recognisable after being redrawn with the current ribbed, fan-shaped wings.
- Light shaft: draw the wedge into a cache once and apply `blur(28px)`, then composite with screen each frame. The first version filled a polygon directly every frame, making its two hard edges look very artificial. Floating dust consists of 46 particles, slowly rising along the light shaft and twinkling.
- The girl sips from a silver cup according to the choreography, closing her eyes when cup>0.7. The cat keeps a squinting smile, with its tail swaying.

## Pitfalls
- The first oil-paint texture used 26000 strokes, α0.05, with directions following noise; the whole wall ended up looking like Van Gogh's swirls (Post-Impressionism). Only after reducing it to 9000 strokes, α0.025, and random directions did it return to the feel of classical oil painting.
- Darkening inside the cat's body contour used 26px, α0.45, making its creamy-white body look like a glass dome. Change this to 14px, α0.22, and use a radial gradient on the white chest to blend the orange fur in softly, leaving no hard boundary.
- The first floor tiles were too bright and too high-contrast, like vector illustration. The perimeter must be darkened, leaving only the pool of light illuminated by the window.

## v2 Revisions (review: too static, 0.20 vs 0.46; the main subjects were blurred while the view outside the window was sharp, reversing the depth of field)
- Revise sfumato to: blurred layer 1.6px (originally 2.6), sharp layer α0.82 (originally 0.38). Soft edges remain, while facial features and contours become clear.
- Enlarge the ornithopter by 1.6, flight path 440→790, pitch amplitude ±0.07; increase birds to 14 and scale them up by 1–1.8.
- Cat: tilt and nuzzle the head around the neck by ±0.16rad, alternate tighter and looser squinting, tail ×2.2, breathing ×3, look turns the head left and right. Girl: hair tips sway ±11px, sip ×1.6.
- Cloud shadows sweep across the river valley outside the window; light-shaft brightness varies by 0.75±0.35 as “clouds pass over the sun”; floating dust increased to 70 particles.
- Frame difference during the still section: 0.20 (review measurement)／0.30 (my measurement)→ 0.37. Original footage: 0.43.