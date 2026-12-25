<!-- 1930s Rubber Hose Cartoon from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/33_rubberhose.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# 1930s Rubber Hose Cartoon

> Source: Migration Test D (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was consolidated and ported to `scripts/engine/scenes/33_rubberhose.js`.

Filename during testing: `scenes/r2_rubberhose.js`, approximately 20ms per frame.

**Pipeline**: Paper-colored monochrome background (vertical wallpaper stripes＋diamond dots, floor tile seams, watercolor darkening in corners, cached) → Sky outside the window (sun face, clouds, trees) → Window frame and polka-dot curtains → Chair → Table (curved legs＋dancing flower) → Girl → Cat → `saturation` desaturation＋multiply #f2e8d2 for fading → Film layer.

**Key Parameters**
- Beat bounce: `bnc(tq, ph) = |sin(π(tq/BEAT + ph))|`, BEAT = 60/128. Each object bounces upward by amp pixels around its own ground-contact point: squash on landing with sx=1+0.09k, sy=1−0.09k, and stretch by approximately 5% while airborne. Object phases are staggered by 0.25 beats: table 0.5, girl 0.25, cat 0.75, sun 0; bow 0.05, slightly behind the body, as follow-through.
- Stepping: All characters and motifs use `tq = floor(t·12)/12` (on twos); the cup-lifting action also steps at 12fps; the film layer uses floor(t·24).
- Character drawing: Use only the anchor points from the skeleton.
  - Head: Draw a large circular face with radius 82 around headC.
  - Pie-cut eyes: White eye shapes＋black pupils, with a wedge cut out of each black pupil using arc(−1.45..−0.85); 3 eyelashes above.
  - Arms: Rubber hose = a single quadratic Bézier from shoulder to hand, constant thickness, black outline +10px.
  - White gloves: 4 fingers, flared cuffs, 3 lines on the back of each hand.
  - Ankle-length polka-dot skirt (modest style).
- Cat: Use `RIG.smooth(K.bodyPts)` for the body, medium gray #a39a84 (=orange), tabby stripes #5e574b, white chest and paws #fbf7ec; the tail is a wavy rubber hose `sin(7q − 9tq)·26q`.
- Film layer:
  - Frame jitter ±1.5/±2px.
  - Flicker: Overlay α0.02–0.09 white on each frame, then 0–0.06 black.
  - Scratches: 3 vertical lines, repositioned according to floor(t·6), so each scratch persists for several frames.
  - 14 dust specks per frame＋an occasional hair.
  - Randomly translate the grain layer by ±20px each frame.
  - Rounded film gate: roundRect r60, plus vignette.

**Motif Animation**: All objects bounce to the beat; the sun face's rays rotate at 1.6rad/s while its face nods to the beat; dancing flower (stem sways left and right ±0.35rad, leaves wave like hands, petals rotate); one smoke ring appears per beat; curtain hems swing to the beat; film flicker and scratches. Motion covers 40% of the area, but most of it is film noise (see ② item 5).

**Pitfalls**
- The skeleton's cat body is a polyline; its straight edges are immediately obvious in a cartoon, so it must be smoothed.
- The entire image must be reduced to monochrome. Apply a single saturation desaturation pass after all characters have been drawn; otherwise, the gloves and cup will retain warm colors.