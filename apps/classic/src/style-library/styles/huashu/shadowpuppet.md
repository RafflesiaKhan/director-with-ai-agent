<!-- Chinese Shadow Puppetry from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/34_shadowpuppet.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Chinese Shadow Puppetry

> Source: Migration Test D (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then ported to `scripts/engine/scenes/34_shadowpuppet.js`.

Experimental filename: `scenes/r3_piying.js`, approximately 121ms per frame (each leather piece rendered separately offscreen, with many multiply operations).

**Pipeline**: Shadow screen (radial warm light from an oil lamp behind the screen＋screen-blended wick hotspot＋3px fabric texture, texture cached) → prop layer (window lattice, table, vase of flowers, square-backed chair, cached) → butterfly → cat → young woman, each group on its own offscreen layer → first stamp an offset soft shadow for each layer, then multiply the piece itself → rivets → control rods → wooden frame.

**Key Parameters**
- Leather-piece function `piece(g, path, col, carve)`:
  - Fill with colour.
  - Carve patterns using destination-out within the clip.
  - Within the clip, stroke a same-colour "leather rim" at 2×edge width to keep the carving from cutting through the outer contour.
  - Stroke a 2.6px dark-brown outline #3a160a.
- Carving pattern library:
  - Fish-roe dots：s14–22，r3–3.5.
  - Floral medallions flowers: 5 elliptical petals, s36–46.
  - Cloud patterns clouds: small Archimedean spirals, line width 3.4, s24–40.
  - Square grid lattice：s26–32.
  - Incised lines lines: line width 3–7.
- Stamping onto the screen: `stamp(layer)` first applies multiply at α0.28, blur 6px, offset (7,5), representing the diffuse shadow when a leather piece is not pressed fully against the screen; then multiplies the piece itself. Transmitted light = screen colour×leather colour, so overlapping leather pieces naturally become darker.
- Colours: red #c0352a, green #2f7d4c, amber #d99a2e (blonde hair＝amber leather), yellow #e2bd4a, blue #2c5a8a, orange #d9782a (cat).
- Screen: radial #fff6d6 → #f2d7a0 → #cf9a58 → #7a4a20; flame fluctuation `fl = 0.5·noise(3ts) + 0.3·noise(9ts)`, with ts stepped at 15fps. Light centre drifts ±26/±18px, hotspot radius 260+40·fl.
- Female-role "empty face": after drawing the hair, remove the entire face using destination-out, draw only the facial contour, then add phoenix eyes (long upward-sweeping line＋lower eyelid＋pupil dots), willow-leaf eyebrows, and a small dab of lip colour.
- Orange-and-white cat mapping: orange = orange leather; white chest, white muzzle, white legs and paws = **entire areas cut out, leaving only leather rims**; tabby stripes = incised lines. This rule applies to all "silhouette/cutout" styles: cut white areas out directly.
- Motion:
  - The young woman sways as a whole around (1260,930) by ±0.012rad; her head rotates around the neck rivet by ±0.06.
  - Cup-holding motion steps at 10fps.
  - Loose wrist: dangle = 0.35·sin(11·ls)·(1 − 0.6·cup), with the cup swinging along with the hand.
  - The cat's head nods around the neck pivot by 0.1·sin(6ts) + 0.05.
  - The tail has 4 hinged segments, each rotating relative to the previous one by 0.3·sin(7ts − 0.9i) + 0.38, with successive delays toward the whip-like tip.
  - Beaded strands on the dangling hair ornament swing.
- Rods: 5px dark-brown lines, blur 1.2px, multiply, extending from the neck, wrist, cat's back, cat's head, and butterfly to the bottom edge of the frame.

**Motif Animation**: The flame makes the light patch across the screen flicker; butterfly (wings flip using scaleX at 12fps, with a control rod), swinging wrist, cat nodding and whip-like tail motion, dangling hair ornament. Moving area 6.8%.

**Pitfalls**
- Table legs overlapping the skirt: after multiply, red×green approaches black, producing a black trapezoid. Darkening at overlaps is correct for shadow puppetry, but keep overlaps away from the visual focal point; simply move the table legs aside.
- The cat's front legs were initially a solid orange rectangle that covered the white chest. Changing them to two almost entirely cutout white legs made the "orange-and-white" colouring readable.
- Rods crossing the main subjects create clutter: route rods downward and outward from the leather pieces, without crossing other characters.