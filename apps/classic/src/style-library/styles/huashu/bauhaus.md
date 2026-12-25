<!-- 1923 Bauhaus Poster from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/12_bauhaus.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# 1923 Bauhaus Poster

File: `scenes/12_bauhaus.js` (about 210 lines). Performance: warm average 5ms, maximum 9.5ms, first frame ≈85ms; determinism passed; lt 0.34→0.46 motion difference: 4.9% of pixels (the black rod, grid window, concentric arcs, cat, ball, and figure all move). On-screen duration: 0.47s (T11 blue square/red circle/yellow triangle/circular-hole transition 0.20s, origin (1330,590) ≈ center of the red circle).

## Pipeline
1. **Fully cached background `bh_bg`**: aged cream paper `#ebe3cf` + enlarged 320×180 fbm image α0.5 (aged mottling) + thin diagonal line spanning (40,170)→(1900,840) (behind the window) + upper-left black horizontal bar (60,61,256,13), red vertical bar (292,105,24,468) + vertical bauhaus (`Poppins-800` 210px, horizontally scaled after `rotate(-π/2)` to exactly 820px long, origin (262,1000), reads bottom to top) + small gray squares + ground line (345,898)-(1860,915) + yellow right triangle + katze (Poppins-800 150px, red `#d3262b`) + two lower-right lines in Poppins-600 31px + black tabletop/chrome tubular legs (three-color linear gradient) + Breuer cantilever chair (same path stroked in 15px dark gray / 10px chrome / 3px highlight offset by 2px) + two grain layers (dark dots at 0.02 density α0.35, aged-print black specks).
2. Red circle cached separately at 520²: base color + `source-atop` overlay of pale fbm mottling α0.55, imitating uneven screen-print/lithographic ink.
3. Characters and composition are entirely geometric: no curved strokes at all, only circles, squares, triangles, and thick rods.

## Motif Animation
- **Long diagonal black rod rotates like a clock hand**: angles measured frame by frame from the original clip (frames 575–579 28°, frame 581 33°, frame 583 37°, frame 585 42°, frame 587 46°, frame 591 49.5°), expressed as `deg = 28 + 21.5·easeOut(clamp((lt-0.26)/0.22))`. Pivot = hub center (1125,195) (confirmed by comparing frames 576/590 in the original: the hub stays still while the lower end sweeps down), rod 27px from -432 to +150, thin parallel line offset 30px, short red rod offset -30px; the arc inside the hub rotates with it.
- **Mondrian grid-window cycling**: 4×4 grid (inner frame 366..794 × 126..561, cells 100×101, gaps 9.5), 6 cells cycle, timed at 13fps with `step=floor(lt·13)`; each cell has a different phase and changes only when `(step+2·sw)%9 < 6` (not on every beat, so the rhythm is not mechanical); cycling colors use only red, yellow, blue, cream, pale blue, and gray. Patterned cells (9px graph paper) and quarter-circle cells are retained.
- **Concentric arcs**: 6 arcs to the right of the red circle, with starting phase oscillating by `sin(9lt-0.7i)·0.05`, radius breathing by `±3`, and arc length sweeping from 55% to 100% over 0.4s—like sound waves pushing outward.
- **Steam above the cup**: one thin 2.2px sine line (26 cycles/170px, `-18t` traveling wave), fading out with a linear gradient.
- **Cat bats the ball into a roll**: right forepaw extends forward 36px and retracts with `tap = sin(clamp((lt-0.05)/0.16)·π)`; blue ball r31 rolls from x712 to 816 with easeOut during `lt 0.13→0.47`, **rotation angle = displacement/radius** (a white diameter line + white dot make the rolling visible), with two speed lines trailing behind during the roll. Tail = 26px thick orange arc + dark-orange dashed stripes of the same width, with angle following `choreo.tail·0.5`.

## Character Geometry (All Anchors Come from RIG)
- **Schlemmer figure**: head = circle r70 (`G.A.headC + (14,-18)`), golden geometric hair pieces = sector covering the back half of the head (-1.95→1.15rad) + forehead triangle + bun circle r34 + rear semicircular hair piece (`G.A.back`); face = black vertical-bar eyes (horizontal bars when blinking), red square cheeks, short black mouth. The entire head group rotates around `G.A.neck` according to `G.tilt` (tilts back when drinking). Torso = blue trapezoid + rear black half-trapezoid (rises and falls with breathe); skirt = black sector r178 + blue trapezoid; limbs = thick black round-ended rods, joints = cream discs + 5px black rings + black center dots. Near arm directly uses `G.A.shoulder/elbow/hand` (RIG IK holds the cup), far arm rests flat on the table (recreating the hand reaching toward the tabletop in the original).
- **Cat**: body circle r100 ((536,805), derived from `K.box`, scales with breathe) + 4 dark-orange horizontal stripes on the left (clipped inside the circle) + lower-right cream sector (orange-and-white color blocking); head = 104 square (`K.headC + (14,48)`, rotates slightly by ±0.08rad with the tail phase) + yellow triangular ears + cream lower face + dark-orange forehead band; eyes = white circles + black vertical-bar pupils.

## Palette
Paper `#ebe3cf`; black `#161514`; red `#d3262b`; blue `#2a58b4`; yellow `#efc12f`; pale blue `#b9cee0`/`#a6c0da`; gray `#c6c3bb`; cream `#f2ecdf`; orange `#ee8a2a`/`#c25a14`; chrome `#c9c9c6`.

## Pitfalls
- The first version calculated cells at 107px, causing a 16px overflow beyond the black frame on the right—derive grid-window dimensions backward from “inner frame width - 3 gaps.”
- Including black among the cycling colors made the whole window suddenly look heavy when a cell turned black, like a broken cell; removed it.
- The figure’s mouth was originally drawn as a long black bar extending beyond the head, matching the original clip, but on the young woman’s face it looked like a cigarette; changed it to a short horizontal line inside the head.

## Still Room for Improvement
- The cat’s head/body were shifted downward relative to the RIG skeleton (to seat the square head on the round body), leaving about a 50px difference from the cat-head positions in the preceding and following eras during transitions.