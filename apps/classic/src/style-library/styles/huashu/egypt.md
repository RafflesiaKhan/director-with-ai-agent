<!-- Egyptian Tomb Painting from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/02_egypt.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Egyptian Tomb Painting

File: `scenes/02_egypt.js` (about 460 lines). Performance: warm max 20.7ms / mean 10.5ms (1920×1080). Prewarm the cache in `init()` during boot, so the first frame no longer stalls for 170ms. Determinism check passed.

## Pipeline
1. **Static layer `eg_static` (cached once)**: plaster wall → hieroglyph columns → window (cornice/coloured-block frame/white background/Aten sun disk/uraeus) → pottery jars×3 → offering table and offerings → gold chair → blue bowl → ground line and multilayer bottom ornamental bands → dark blue band → top/left/right coloured-block borders.
2. **Animated motifs (drawn every frame, inexpensive)**: flowing water-ripple hieroglyphs, Aten rays＋opening and closing little hands at their tips, two long rays extending toward the cat and holding ankhs, scarab pushing a sun ball.
3. **Characters**: redraw using Egyptian conventions; do not use RIG.drawGirl/drawCat, only their anchors and choreography.
4. **Mural surface**: `eg_surface` mottling layer in `multiply` over the entire image＋`P.grain` grain＋6 random-walk hairline cracks (the cracks are drawn in the surface layer, so they cross the figures like aging on a real wall).

Egyptian murals use “no perspective, flat fills, outlines.” **Do not use any brushstroke renderer** here, and do not make the lines boil either (clean 2.2–2.8px dark brown lines `#2a1810` look right). The period feel comes entirely from conventions (profile face with frontal eye, frontal shoulders)＋palette＋pattern density.

## Palette
Wall `#eadcb8`→mottled shadows `#d8c597`; four-colour border: red `#b8322a`, blue `#2a58a8`, yellow `#e2b13a`, green `#2e8a55`, with off-white `#f2ead6` between blocks and black seams `#231a14`; gold `#e0ab38`/dark gold `#a8741c`/light gold `#f3d27a`; dark blue band `#1c2236`; red column dividers `#9a2b22`; Aten sun disk `#c8372b`, rays `#c23a2a`, little hands `#b4452c`; skin `#e6b282` (the pale yellow ochre used for Egyptian women); cat: orange `#e08a3c`, stripes `#b45a1c`, white `#f6efe0`; scarab: lapis blue `#2c56b0`＋turquoise `#3fa6a0`.

## Hieroglyphs (the strongest period cue)
- Implemented **24 glyph functions** (ankh, sun disk, bread, reed, owl, falcon, heron, horned viper, Eye of Horus, cartouche, scarab, seated person, leg, arm, basket, house, three vertical strokes, feather, djed pillar, shen ring, jar, lotus, nfr, mouth, water ripples), each drawn with 10–20 strokes within a ~50px box, with its own candidate colours. Line width 3.1 (about 3px after scaling), `round` caps.
- Column placement measured from the source footage: 3 columns on the left x=78..306/y=66..566, 4 at upper centre x=852..1172/y=66..452, 4 on the right x=1560..1866/y=252..882, 1 to the cat’s left x=298..366/y=614..886.
- Layout: seed `U.rng(1350)`, fill downward column by column, glyph scale = column width/78×(1.0–1.14), spacing 6–11px; **no adjacent repeats within a column, each glyph ≤3 times per column, scarab/water-ripple weights reduced by 60%** (the first version had no limits, so the screen was full of scarabs and looked like stickers).
- Calculate the layout and store positions during module initialization—this lets the water-ripple glyphs stay outside the cache and be drawn separately every frame. Guarantee at least 6 water-ripple glyphs.

## Motif Animation (all driven only by lt/t, deterministic)
| Motif | Method | Numbers |
|---|---|---|
| Scarab pushing a sun ball | x(lt)=800+642·(lt−0.394), measured from the source footage at 10.7px/frame; loop modulo 2160; ball rotation angle = ball centre x/radius; two leg poses `floor(lt*15)%2` (switch every 4 frames at 60fps) | Overall ×1.22, ball r=23×1.22 |
| Aten hands opening and closing | open=0.5+0.5·sin(2π·lt/0.4+k·0.9), finger spread angle (0.1+0.24·open) | Period 0.4s, 13 inside the window＋2 outside |
| Subtle ray tremor | Endpoint x+=3·sin(7t+1.3k), y+=2·cos(6t+k) | ±3px |
| Flowing water-ripple glyphs | zigzag phase = floor(lt·12)·0.5, stepped at 12fps, looping every 4 steps | 0.33s/loop, like frame-by-frame hand drawing |
| Holding the cup | `cup = lerp(0.8,1,choreo.cup)`: in the source footage she “keeps drinking with the cup at her lips,” so use only the final 20% of the cup raise＋choreo.sip head tilt | — |
| Cat | choreo.tail tail swish (RIG.cat.tailPts), blink (t≈2.18–2.30, falling exactly within this segment’s lt≈0.77–0.89), breathe upper body | — |

Motion amount: between lt 0.45↔0.9 (avoiding beat-impact scaling), 3.5% of pixels move, concentrated in the ray hands, cat’s tail, girl’s head and arms, and scarab—not much movement, but all at visual focal points.

## Characters: Egyptian Conventions
**Girl** (`RIG.girl({dy:-25})`, with dy placing her feet on the ground line at y=900):
- Use `G.face` for the profile; draw the **frontal eye** separately: almond-shaped white eye＋black pupil r4.2 touching the upper eyelid, 3.2px upper eyeliner extending backward 18px (kohl wing), long eyebrow.
- **Frontal shoulders**: do not use G.torso for the torso; draw a broad trapezoid at x 1270–1452 (both shoulders visible, broad at the top and narrow at the bottom).
- White linen: fill with skin colour first, then overlay white at `alpha .9` → a little skin colour shows through＝translucent linen; 27 fine Bézier pleats fan from waist to hem (clipped inside the skirt, `rgba(120,96,70,.5)` 1.3px), with vertical chest pleats spaced 9px apart.
- Broad collar: 5 concentric half-ellipses (blue/red/green/gold/blue, rx 50→88, ry 24→55), with 18 alternating red and blue teardrop pendants around the outer edge.
- **Golden braids**: clip to the wig silhouette, then draw 15 vertical braids, each = 11.5px dark-gold base line＋8.5px gold line＋diagonal segments alternating left and right every 8px (herringbone pattern), with staggered ends. The first version filled the hair with little round beads and looked like “golden caviar”; switching to long strips＋diagonal segments made it read as braided hair.
- Gold headband (Bézier 15px black base/11px gold/3px light gold)＋trailing rear ribbons, large gold earrings, gold armlets (gold 8px＋blue 2.5px horizontal stripes).
- **Cup-holding arm**: RIG’s default hand is beside the cup and its shoulder is in the middle of the torso, sending the elbow far outward. Change this to “hand supporting the cup from beneath (at the stem),” move the shoulder to the front shoulder (1282,476), and use `RIG.ik2(sh, hand, 140, 160, -1)` to let the elbow hang down in front of the chest.
- Blue lotus cup: petal-shaped bowl＋three pale blue petal lines＋stem, following G.cup’s position/tilt.

**Cat＝Bastet seated pose** (`RIG.cat({dy:-5})` supplies headC, tailPts, blink, breathe; draw the body separately):
- Silhouette: upright chest＋rounded haunches, with **front legs included in the silhouette**; one continuous white area from chest to front paws, then two lines separating the front legs＋toe lines. The first version drew the front legs as two independent white columns, making them look like bowling pins.
- Profile head＋tall pointed ears＋frontal almond eye (yellow `#e8cf4a`, slit pupil, winged black eyeliner), white muzzle, whiskers, gold earring.
- Clip the collar inside “body∪head” (merged with `Path2D.addPath`), otherwise the round head outline juts through the neck; gold Eye of Horus pendant.
- Orange tabby: 9 dark orange arcs on the back, 4 on the thigh, 5 on top of the head, one transverse tail stripe every 3 sample points, white tail tip.

## Pitfalls Encountered
- The selfcheck 0.2↔0.7 difference makes this segment look as though “the entire image is moving”—that is the engine’s beat-impact scaling (lt<0.36s), not scene motion. Compare two frames at lt≥0.4 to see the actual movement.
- The first `P.texture` generation takes about 170ms; prewarm it in `init()` (called during engine boot), or it will stall on the first frame of the T01 transition.
- The rubble in the source ref is transition residue, not scene content; do not copy it (it is absent from the design sheet too).
- Leave only bare wall in the year-label area 1500–1890×40–210; starting the right-hand hieroglyph columns at y=252 avoids it exactly.
- Review revision: at the cat’s original size, its ear tips were at y≈530, overlapping the coloured blocks at the bottom of the window frame (y 530–560), making its head look stuck into the frame. Use the feet (540,898) as the anchor and scale the whole cat to 0.85 with a canvas transform (RIG.cat remains s=1), placing the ear tips at y≈585; convert the endpoints of the two long rays through the same transform using `catPt()`, so the little hands still land at the cat’s head/muzzle; move the back line and haunches forward 12–20px to make the Bastet seated pose more slender. **Lesson: aligning the cat/person and window frame separately to standard composition boxes is not enough. The two boxes come very close at y≈540–600, so parts extending beyond the skeletal box, such as taller ears, need a separate clearance check against nearby objects.**

## Revision v2: Egyptian Scene Too Static (Review Report Item 3)
Measurement: full-film renderFrame, static-section frames 112–140, mean absolute difference between successive frames at 480×270 (counter masked out). **Before 0.32 → after 0.84 (source footage 0.90)**, performance warm max 21.7ms.
- **Cup cycle**: for lt<0.35, raise it to the lips following choreo; afterward, use one cycle every 0.6s `cup = 1 − 0.46·(1−cos 2πu)/2` (lower the cup away from the lips to 0.54, then raise it again); when the cup is at the lips, add head tilt `sip += 0.3·clamp((cup−0.78)/0.22)·(0.65+0.35·sin 13lt)`, bringing the head angle to ~0.2rad. This contributes the most.
- **Inscriptions being written**: every 0.12s, take 6 glyphs from a shuffled glyph list (seed 77, spanning all columns): first erase them with a wall-texture `drawImage` subrectangle, then trace the strokes with `setLineDash([p·95, 999])` (each subpath’s dash restarts independently, conveniently resembling stroke-by-stroke writing); filled areas appear only at p>0.55; stroke colour settles from bright gold `#f6c846` back to its original colour, with a 10px gold shadowBlur afterglow, completing in 0.36s. About 18 glyphs are being written simultaneously.
- **Aten pulsing**: period 0.45s; ray lengths vary sequentially across the fan by ±9% (phase −0.55k, like a sweeping wave), line width 2.2→3.8, overall hand scale 0.9–1.2, finger spread angle 0.03–0.45; a gold halo outside the sun disk＋a bright ring pulse, with the disk redrawn over the halo to preserve its red colour. Clamp hand coordinates inside the window (x 428–752, y≤512), otherwise the frame clips off half a hand when the rays extend.
- **Cat**: tail amplitude `tail·2.1 + 0.25·sin 9.5t`; quick ear twitches with offset phases (one 0.1s twitch every ~0.38s, rotating 0.32–0.38rad around the midpoint of each ear’s base).
- Lesson: fine-line motifs such as Aten rays and water-ripple glyphs barely register in frame differences at 480×270. **To measure “visibly moving,” use localized actions covering enough area** (arm＋head, erasing and rewriting whole glyphs); fine-line swaying is only an embellishment. The first version of the disk pulse overlaid translucent orange on the disk, washing the red disk out to orange at the peak; replace this with an external halo＋bright ring.