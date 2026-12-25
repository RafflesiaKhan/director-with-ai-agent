<!-- Rembrandt Chiaroscuro from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/32_rembrandt.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Rembrandt Chiaroscuro

> Source: Transfer Test D (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/32_rembrandt.js`.

Filename during testing: `scenes/r1_rembrandt.js`, approximately 47ms per frame.

**Pipeline**: Fully lit base painting (draw the room, leaded diamond-pane window, and Turkish table rug in their “fully lit” colours) → repaint the background with broad brown brushstrokes, then blur 2.2px and overlay at 75% (a blended ground) → table rug on a separate layer, fine brushstrokes → character flat colours + volume gradients + fine brushstrokes → character “lost edges” treatment → **lighting map multiply** → brighten window glass with screen + passing cloud shadows → bristle-brush impasto → candle flame, airborne dust in the light shaft, steam → cached craquelure, grain, and vignette layers + soft-light golden-brown glaze.

**Key Parameters**
- Lighting map: base colour rgb(30,21,13), equivalent to ambient light 0.13. Composite with lighter:
  - Light shaft: wedge-shaped polygon, blur 40px, cached, α 0.8–0.95.
  - Window itself: r330.
  - Face light pool: r250 α0.95. Chest: r230 α0.55. Cat: r240 α0.8. Tabletop: r280 α0.6.
  - Candlelight: r190+40·fc, α 0.6+0.4·fc.
  - “Separation light” on the wall behind the girl: r300 α0.35. Rembrandt often brightened the wall behind a figure’s shadow side to separate the figure from the background.
  - Apply the complete map with multiply.
- Flicker: `flick(t) = 0.5·noise(2.2t) + 0.25·noise(6.5t)`; light-pool centres drift ±14px with noise(0.9t); cloud shadow `cloud = 0.5 + 0.5·sin(2.2t − 0.6)` scales window light by ×(1 − 0.35·cloud), while a dark radial patch crosses the glass at 260px/s.
- Background brushstrokes: cell18, len54, w16, jitter 6, angle −0.9 + 1.6·noise(0.003); palette mixBase 0.7.
- Lost edges: first draw the character layer at full opacity with blur(2.4px), then overlay a sharp layer at α0.62. The shadow side merges into the background while facial features remain recognisable.
- Impasto (bristle brush): one stroke = round(w/1.3) parallel fine bristles, each with brightness ±17, randomly shortened at both ends by 0–25%, line width 1.4–2.6; one cast shadow underneath at α0.28; scatter 2+w/3 highlights along the upper side. Use only in lit areas: blonde hair, neckline, porcelain cup, pearls, the cat’s white chest, and the top of the cat’s head.
- Overlay layers: craquelure α0.28×0.28; grain density 0.05 α0.12; vignette 0.75; soft-light rgba(200,140,60,.35).

**Motif Animation**: Candle flame (noise-driven sideways lean and height jumps), window light dimming under cloud shadows and recovering, 70 airborne dust particles in the light shaft (visible only inside the shaft, flickering over 24 frames), lifting the cup, steam. Moving area 8.0% (0.45↔1.0s).

**Pitfalls**
- The first impasto version used three tidy lines: “offset shadow + main stroke + bright ridge,” which read as white stickers/adhesive bandages. Switching to a bristle brush made it look like paint.
- Copying a local region back from the original image (`drawImage(b, x,y,w,h…)`) also brings back the background without brushstrokes, creating rectangular patches. Props should be drawn on a separate layer after the brushstrokes; do not copy regions.
- Grain at density 0.12 / α0.22 covers the face in dirty specks; 0.05 / 0.12 is just right.
- Draw the hand before the cup, or the hand’s ellipse will cover the porcelain cup. The order in drawGirl is “hand→cup→thumb”; follow this order when redrawing it yourself.