<!-- Pop Art (Lichtenstein Comic Panel + Warhol Four-Panel Grid) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/13_pop.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Pop Art (Lichtenstein Comic Panel + Warhol Four-Panel Grid)

File: `scenes/13_pop.js` (about 230 lines). Performance: warm average 6ms, maximum 9ms, first frame ≈45ms; determinism passed; lt 0.34→0.46 motion difference: 11.6% of pixels. On-screen duration: 0.47s (T12 yellow lightning halftone transition: 0.16s).

## Pipeline
1. **Ben-Day dots = `createPattern`, zero cost**: Draw 5 circles at the 4 corners + center of a small pitch×pitch tile = a 45° grid (diagonal spacing pitch/√2). Wall: pitch 24, r5.6, blue `#2f5cc8` on white (diagonal 17px, matching the 17px period measured by FFT in the original footage); skin: pitch 13, r3.3, red `#e2483c` on skin tone `#fae0cc`; yellow ground: pitch 14 r2.2 α0.18 for faint printed dots. For skin, use `fillStyle = pattern; fill(path)`, two orders of magnitude faster than `PAINT.halftone` (per-dot getImageData), with the pattern aligned to screen coordinates so it does not “swim” as the character moves.
2. **Fully cached background plate `pop_bg`**: Comic panel outer border: 6px black; white baseboard: 754–792 (6px black lines at top and bottom); yellow ground: 796→990/1003 (slightly sloping horizon); red band; MEANWHILE... (`Bangers-400` 46px, yellow background with 5px black border); Warhol white picture frame + blue windowsill line; blue chair; paper grain.
3. **All characters use “thick 5px black outlines + flat fills”**, with a single `ink(c, path, fill, lw)` function throughout; highlights use short, thick white strokes; shadows use `hatch()`: black diagonal lines spaced 10px apart and 3.5px wide, clipped inside an ellipse.

## Motif Animation
- **Warhol four-panel palette cycling**: 4 palettes (background/face/lower face/eye shadow/lipstick), `step = floor(lt·11)` (changes about every 5.5 frames; the original changes at frames 601, 605/606, 612), with panel i using palette `(i+step)%4`. Cat face = RIG.smooth 9-point head shape + lower-face ellipse + black patch on the right (a black shadow suggesting screen-print misregistration) + eye shadow/lipstick/nose/whiskers; two white glass reflections in the upper-right panel.
- **Three thought-bubble dots flash in sequence**: Original footage: “dot 1 frames 612–615, dot 2 frames 614–617, dot 3 frames 616–618” → a cycle every 12 frames, with dot k lit when `((f-2k) mod 12) < 4` (r20, jumps up 6px), otherwise r12. Bubble = 10 circles, first all stroked in 11px black, then all filled white (the most concise way to draw a union outline).
- **WIGGLE WIGGLE burst shakes**: Hash jitter stepped at 30fps: ±8px/±6px/±0.03rad; outer white burst (14 points, randomized radii 128/178) + inner yellow burst + two lines of red `Bangers-400` 82px text (12px black stroke + 4px black drop shadow); 10 surrounding black triangular action lines pulse in length with `0.85+0.25·sin(40lt+2i)`.
- **Cat wiggles its rear, preparing to pounce**: Apply period-style deformation using RIG.cat anchors—crouch: a custom 10-point body contour (with `K.box` as the origin), head lowered to `K.headC + (22,104)` and tucked against the body, white oval front paws stretched forward; wiggle: `wig = sin(lt·2π·6)·16` (6Hz, ~3 times in 0.47s), with point weights `clamp((560-x)/140)` → greater displacement toward the rear, plus an upward lift of `|wig|·0.6`; stripes and tail follow the same deformation; three curved action lines beside the rear move with wig.
- **Young woman holding a cup**: RIG IK cup-holding pose; cup = white cup + blue diagonal stripes + coffee; steam consists of two black wavy lines jittering at 14Hz.

## Young Woman (Lichtenstein)
- Big blonde waves: hair mass (19-point smooth, rear edge bulges with `sin(2.1i+4t)·14`) + 7 circular curl clusters (r30–48, arranged along the rear edge), **first stroke all in 10px black, then fill all yellow = union outline**; inside each curl cluster, one 4.5px black C-shaped arc + one dark gold `#d9a514` arc = Lichtenstein’s sculptural curls; 5 black S-shaped strands, 2 white highlights.
- All skin (face, neck, hands, legs) uses red Ben-Day dots; red dress (cut off at the knee, with a curved rather than rectangular hem clip) + white highlight strips; two dotted legs + red high heels (7-point polygons); large eyes (whites 12×8.5, blue irises r7, highlight dots) + 3 thick eyelashes + eyebrows raised 5px; enlarged red lips.

## Palette
Black `#141414`; paper `#f3eedb`; blue `#2f5cc8`; yellow `#f7d52c`; red `#d8232a`/`#a8161c`; white `#fbf8ee`; skin `#fae0cc` + dots `#e2483c`; blonde hair `#f8d62c`/`#d9a514`; cat `#f39a2c`/`#c4561a`; Warhol backgrounds `#9ccf3a/#e0359a/#2fc0b0/#f08a2a`.

## Pitfalls
- Drawing the cat’s head at its original RIG position leaves it floating above the crouched body (with a gap); in the crouching pose, move the head down ~100px and tuck it into the body.
- The first version of the hair was just one slightly wavy yellow mass, which looked like a draped cloth from a distance; the distinctive look of Lichtenstein’s blonde hair comes from “curl clusters + black C-shaped arcs.”

## Room for Improvement
- The young woman in the original footage has tears and a white collar (the classic Lichtenstein crying girl); these were removed from the design sheet, so I did not add them either; a speech balloon could make it feel more like a “comic.”