<!-- Cave Painting from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/01_cave.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Cave Painting

File: `scenes/01_cave.js` (about 330 lines). Final performance: warm max 22ms / mean 21.1ms; cold (cache building) completes during engine boot; determinism passed; motion difference between 0.2↔0.7s: 3.9% of pixels.

## Pipeline
1. **Rock wall (fully cached, `cave_relief`/`cave_bg`)**
   - Compute the height field at half resolution, 960×540: `fbm(x·0.0022,4oct)·1.0 + fbm(x·0.011,3oct)·0.16 + noise(x·0.05)·0.03` (coordinates use full-resolution pixels).
   - Derive normals using finite differences ×52, with light L=(-0.55,-0.62,0.56) (upper left), `shade = clamp(0.5+(dot-0.56)·0.9)`; blend the base colours `#ce925a` (light ochre)/`#6e4426` (dark)/`#b6643a` (red patches) using two layers of low-frequency fbm, then ×(0.72+shade·0.55). Upscale to full screen with smooth interpolation → gentle relief.
   - Overlay two layers of `P.grain` (dark density 0.22 α0.32, light 0.10 α0.28) for grain; 10 random-walk cracks (turn angle ±0.45rad per step, step length 14–40px, 12% branching probability), with a light line offset by +1.6px beneath each dark line → an incised look.
   - Vignette: radial gradient r 260→1180, outer edge α0.8; static warm light at the centre uses lighter (α0.36) and illuminates only the rock wall.
   - **Pitfall: increasing the mid-frequency coefficient in relief (0.35, ×60 normals) turned the entire wall into camouflage/sand dunes, and the textured figures looked dressed in camouflage**. Reducing the mid-frequency coefficient to 0.16 and normals to ×52 finally made it look like rock.
2. **“Pigment absorbed into rock”**
   - All shapes use the same `shape()` drawing method: first stroke with the **fuzz pattern** (sparse charcoal dots, width 2lw+7) → then stroke with the **ink pattern** (charcoal black, 7% random holes + larger holes where noise >0.58, width 2lw) → finally apply a flat fill to cover the inner half of the stroke. Result = solid charcoal lines + sprayed, fuzzy edges, with painter’s order naturally handling occlusion (arms cover the coat’s lines).
   - Charcoal “boiling”: randomly translate two 256 patterns once every 1/9 s using `pattern.setTransform`; geometry stays still while the grain jumps, cheaper than jittering paths and without deformation.
   - After drawing the entire pigment layer, overlay `cave_figtex` using `source-atop`: rock shadows→black α(0.5-v)·150, highlights→warm white α(v-0.5)·50, dark/light grain, and low-frequency dry/wet patches α≤70. **The pigment layer requires only one full-screen composite**, hence 19ms.
   - All fills are opaque flat colours, “dirtied” by the texture; do not use multiply to layer pigment—the chalk (the cat’s white) will disappear.
3. **Negative handprints/pawprints**: Gaussian spray dots on a temporary 320² canvas (σ46·s 3200 dots α0.15–0.6 + σ28 1400 dots), then `destination-out` a solid hand-shaped mask, and finally fill the mask with `#f6e2bc` at α0.3. **The hand shape must be filled into the mask piece by piece**: using addPath to combine the palm ellipse and finger capsules into one Path2D and filling once causes oppositely wound subpaths to cancel under nonzero, leaving gaps (encountered in r4).
4. **Firelight**: one radial-gradient layer per frame, centred at (1000+40·noise(t·3.1), 540+26·noise(t·2.3)), intensity `0.13+0.09·noise(t·8.5)+0.04·sin(21t)`, **composited using overlay** (α=intensity×2.6). Add another outer vignette that breathes inversely to the firelight. Pitfall: lighter initially washed the girl’s blonde hair and hide clothing into pinkish white, losing their ochre saturation; switching to overlay restored the colours.
5. **Embers**: three groups of `P.particles` (left 0–360 ×11, right 1540–1920 ×12, centre ×5), y drifting from 1110 to 120, life 5.5s; bright cores r 2.2–4.6 + halos 3.2 times larger, `|sin(6t+1.9i)|` flicker, `sin(q·π)` fade-in and fade-out, lighter compositing.

## Motif Animation
- **Two poses for the bison/horse**: `ph = floor(t·60/7)%2` (switch every 7 frames), two sets of leg endpoint coordinates (extended/tucked), head rotation ±0.07rad around the neck pivot, overall y alternating -3/+1px; horse and bison are out of phase. Legs use charcoal lines only (as in the original footage); bodies are filled silhouettes + a 22px dark wash along the spine (Lascaux-style shading).
- **Lifting the cup**: did not use RIG’s cup trajectory (table→mouth; the table point sits in front of the girl’s chest, unlike the original footage’s “arm extended, holding the cup in midair”). Custom trajectory: `hold=(1084,506)` → `mouth=HP(1224,380)`, progress `k = choreo(max(0,lt-0.95)).cup` (shift the entire choreo curve by 0.95s to match the cup lift beginning at frame 58 in the original footage), arm uses `RIG.ik2(G.A.shoulder, cup+(34,10), 170,128,-1)`; `RIG.girl({cup:k})` still handles the backward head tilt and slight drinking tilt. k reaches 1 at lt≈1.85 (end of the T01 transition).
- **Steam**: three charcoal lines `x0 + sin(13q − 11t + 1.3j)·6`, 58px tall, following the cup.
- **Cat**: RIG.cat’s head/eyes/nose/earInner/stripes/tailPts anchors + a custom pear-shaped body, white chest, white forelegs, and thigh arcs; tail = three fuzz/ink/orange strokes + one cross-stripe every 4 sample points; blinking comes from choreo.blink.
- **Cat size (review revision)**: at RIG.cat’s original size, the ear tips were at y≈535, intruding into the mural frame’s bottom edge (550). Scale the entire cat by 0.86 around its feet at (540,905) using a canvas transform (translate→scale→translate; RIG.cat itself remains s=1). The ear tips move to y≈582, leaving about 30px below the frame, while the feet stay fixed. Line widths also scale by ×0.86, with no noticeable difference.
- **Title**: `Kalam-700` 78px letterSpacing 7, horizontally scaled to 930px wide, `#9b2a18`, drawn into the pigment layer (also receiving the rock texture). α = t<0.933 ? 1 : 1-(t-0.933)/0.2。

## Motion-Level Revision (review metric: average frame-to-frame difference at 480×270 over static-section frames 21–84)
Recreation 0.62 vs original 0.86: too still. Add only local motion, without relying on full-screen flicker:
- Firelight: intensity `0.14+0.11·noise(9.5t)+0.04·sin23t+0.03·sin37t`, centre wandering ±60/±36px (previously ±40/±26). Tried larger values (±0.16, ±90px), which pushed the metric to 1.22 and made the image feel unstable, so dialled them back.
- Embers 28→49 (left 20, right 20, centre 9), bright cores r 2.6–5.4, halos α0.32, 3.6 times larger, flicker `0.3+0.7|sin|`.
- Handprint pulsing: overlay a warm radial gradient r=105 on each handprint (lighter), α=0.2·clamp(0.5+0.9·noise(7t+3.7k)), each with an independent phase.
- Bison/horse bobbing ±3→9px vertically, ±3px horizontally, head sway ±0.12rad.
- Small cat-head movement (matching original frames 65–81): over lt 1.08–1.35, use a `sin(πq)` envelope to raise and rotate the head −0.16rad around the neck pivot (596,680), push RIG.cat look to 1.5, and add 60Hz ear tremors of ±0.06rad.
- Result: **0.62 → 1.06** (original 0.86); per-frame max 22ms.

## Adapting the Girl to the Period
Red ochre `#9c3520` silhouette (face/neck/arms/lower legs), with only one almond-shaped eye in profile (cream-white sclera + black pupil + one eyelash, becoming an arc when blinking)—this stroke is key to the “young girl” impression; blonde hair uses a yellow ochre `#cf8f2c` fill + 6 wavy `#6e3c0e` strands (amplitude increasing along their length), with a wavy outline too; the lower portions of the strands gradually stop following head rotation (HB function), preventing the whole mass of hair from swinging when she tilts her head back to drink. Knee-length hide coat = G.torso + custom hem (a ±16px jagged furry edge every 15px), `#b06a2c` + 26 “round spot + 7 small dots” leopard markings + 18 short fur strokes; hide the seam by “stroking both pieces first, then filling them together.”

## Palette
Wall `#ce925a/#6e4426/#b6643a`; charcoal `#21150d`; red ochre `#9c3520`/dark `#74261a`; yellow ochre (cat) `#c9772f`; blonde hair `#cf8f2c`/`#6e3c0e`; hide `#b06a2c`/spots `#4e2610`; chalk `#f0dfbf`; bison `#8c3d22`/head `#76301a`; horse `#cf8236`; stone `#c98c50`/`#c08048`; tabletop `#d49a5a`; handprints `#8e2a1a`; embers `#ffe082`.

## Further Improvements
- The girl’s body uses RIG’s realistic curves, which are “too smooth” compared with genuine cave-painting figures; a more primitive approach would downsample the outline to 12–16 points and increase the hand-drawn jitter.
- The rock relief is static, and the firelight changes only brightness, not shadow direction; making the “rock relief appear to move under flickering firelight” would require interpolating between two shade maps with different lighting directions according to the firelight (+1 full-screen composite).