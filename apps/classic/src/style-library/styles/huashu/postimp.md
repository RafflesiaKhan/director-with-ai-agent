<!-- Post-Impressionism · 1889 Van Gogh (Reference Implementation) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/09_postimp.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Post-Impressionism · 1889 Van Gogh (Reference Implementation)

File: `scripts/engine/scenes/09_postimp.js`, approximately 110ms per frame (three full-frame brushstroke passes). Follow its structure for the other periods.

## Pipeline
Flat-colour base (large areas of wall/floor/window/bed) → Flow-field brushstroke repaint (regional palettes) → Prop layer (table, chairs, vase, picture frames, pendant lamp, with separate small brushstrokes using source-atop) → Environmental linework (deep blue 4.5px, 8fps line boil) → Characters (flat colours → fine brushstrokes using source-atop → line touch-ups and facial features) → Animated highlights (expanding dashed rings around the lamp glow, twinkling stars, rising steam).

## Key Parameters
- Direction field: walls vertical −π/2 ± 0.22·noise; floor follows perspective lines toward the vanishing point (960,330); starry sky follows the tangent of the nearest vortex ＋0.3t rotation; lamp glow follows the circumference; headboard vertical, bedsheet nearly horizontal.
- Three brushstroke passes: neither wall nor floor cell10 len22 w6.5; walls cell14 len64 w8; floor cell12 len46 w8. Stroke outline 0.8–0.9, mixed with 40–45% deep blue. Change seeds at 8fps.
- Regional palettes (P.swatch, mixBase 0.3–0.45): walls `#7f9be6 #5f7fd8 #a7bbf2 #6c6fd2 #8ad0e6 #c3cbf6 #4f6cc8 #9a8fe0`; starry sky `#22339a #2f4fb8 #5c86dc #8fb6ee #1b2a78 #3c6bd0`; floor `#c0573c #a8453a #d7774a #8e3b30 #5f8f6a #c96a52 #e08a5c`.
- 7 orange/light-orange spiral bands on the cat (clipped to the body, rotating at 0.6rad/s)—the original film’s “vortex cat”.

## Pitfalls
- Using the same parameters across the entire image blurs it into a carpet: walls, floor, and everything else must be split into three passes.
- Large brushstrokes break up small objects: always separate them into the prop layer.
- Colour jitter alone produces “noise in the same blue”; the Van Gogh feel comes from the dozen or so hues in the regional palettes.