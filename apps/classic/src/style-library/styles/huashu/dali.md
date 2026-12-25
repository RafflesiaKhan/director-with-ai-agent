<!-- Dalí Surrealism from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/23_dali.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Dalí Surrealism

> Source: Migration Test B (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was consolidated and ported to `scripts/engine/scenes/23_dali.js`.

Filename during testing: `scenes/c2_dali.js` (approximately 235 lines). Median frame time 47ms (first frame 84ms); frame difference 4.6%.

**Pipeline**
1. Split the base into three caches because the shadows must sit between layers: `dali_bg` (sky, sea, rocks, ground) → draw shadows each frame → `dali_wall` (fragmented wall with a window opening + dead branches) → `dali_block` (stone table block + stool) → soft watches → characters.
2. **Volumetric fill `vol(c, path, x0,y0,x1,y1, a, b, occl, blur)`**: Fill with a linear gradient, then stroke a dark edge inside the clip using shadowBlur to create an inner shadow. There are no outlines anywhere; the rounded, academic-painting feel relies entirely on this.
3. **Long shadows**: Project each object's silhouette onto the ground with a sheared affine transform, `setTransform(1, 0, −kx, ky, kx·yg, yg·(1−ky))`, where yg is the object's ground-contact line (wall 700, table/cat 905, person 930). Draw all silhouettes onto a single offscreen canvas first (solid black), then composite the whole canvas at α 0.55 with blur 1.5px to prevent overlapping shadows from becoming darker. Clip to retain only the ground portion (y > 594). `kx = 0.85 + 0.6·easeInOut(lt/1.2)` makes the shadows visibly lengthen over 1.2s.
4. **Soft watches `softMap(o, sag)`**: Local disc coordinates (u,v) → screen. The portion where v ≤ fold lies on the tabletop (y compressed to 0.28–0.32); the portion where v > fold hangs down: `X = cx + u·(1 − flare·q)`, `Y = … + d·(0.62 + 0.3·sag) + central droop Gaussian + sin ripples`. The outer rim, dial, 12 hour markers, two hands (sampled along the mapping into soft curves), and fold highlights **all use the same mapping**.

**Key parameters**: `flare = −0.12`; a negative value lets the hanging portion spread outward like soft fabric, with a rounded lower edge; a positive value narrows it into an ice cream cone. drip 0.18–0.4. sag goes from 0.1 → 1.4 over 1.2s: the first version used 0.35→1.0, and the review feedback was “the watches don't visibly melt.” Three watches: windowsill R72, table edge R88, dead branch R64 (fold −34, mostly hanging down). Hand rotation speed 4.5–6.5 rad/s.

**Motif animation**: Three soft watches continuously droop, with hands rotating at different speeds; a stilt-legged elephant on the horizon (four thin legs stepping alternately with a phase difference of π/2, knees bending slightly at 0.52 of the leg height, body bobbing subtly at 14Hz, an obelisk on its back) moves left at 70px per second; 9 ants crawl in elliptical paths around an orange pocket watch; long shadows lengthen; the cat's tail softens and droops (tail-tip y + q²·34).

**Characters**: A Spanish girl in a light blue long dress + white turn-down collar, with blonde hair in a bun and no outlines; volume comes from gradients + inner shadows, and facial features use fine dark brown lines. The cat uses an orange gradient, with stripes drawn using a translucent brush with blur 2px (soft), and radial gradients for the eyes; replace the white chest with a smooth ellipse at (606,768), 40×92, rather than using `K.white`.

**Palette**: Sky `#22407c → #5f88bd → #e9dcae`; sea `#8aa6b8 → #4f6f86`; rocks `#e8c27a / #9a6a34`; ground `#d2ad70 → #7a5129`; wall `#f4ead2 → #cdbf9f`; watch gold `#f0d27c / #9a7426`, dial `#f6efd6`.

**Pitfalls**
- The first version projected shadows toward the viewer (ky>0 downward), so they were completely cut off by the bottom edge of the frame. Place the sun low in the front left, with shadows stretching toward the back right (y′ = yg − ky·(yg − y)).
- Shadows fall on the ground and must be drawn beneath the wall and table, so the base must be split into layers rather than kept in a single cache.
- With soft watches, flare>0 plus increased drip produces an ice cream cone.
- This counter sits against a dark blue sky; the original dark brown text was invisible, so it was changed to cream text + a dark drop shadow.

**Further improvements**: The figure still looks somewhat like a vector illustration; add finer highlights and reflected light in the shadows. The reclining, soft-bodied “self-portrait” creature from *The Persistence of Memory* could serve as a fourth motif.

---