<!-- 1993 Early Ray-Traced CGI from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/15_raytrace.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# 15_raytrace · 1993 Early Ray-Traced CGI

No 3D engine: use 2D Canvas “shading conventions” to fake renderer output.

## Plastic Shading (Apply to Every Part)
`plastic(c, path, base, hx, hy, R)`:
1. Fill with the base colour;
2. Apply a radial gradient centred on the highlight point (hx,hy), with radius R: 0→white .55, 0.28→white .06, 0.62→transparent, 1→deep purple `rgba(10,0,30,.42)` (darkened edges＝volume);
3. Ambient reflection: overlay a stroke of `rgba(70,150,150,.28)` using `lighter`, width 0.18R, offset 0.04R to the left—the wall is teal, so the reflection is teal;
4. Add one hard-edged white elliptical specular highlight (0.16R × 0.09R, opacity .85). This stroke feels the most like 90s Phong shading.

Use `cyl()` for limbs: run the gradient across the limb’s normal direction (dark .25 → a narrow white .5 band at 22% → dark .45), then draw a thin white highlight line along 20%–75%.
Use RIG.girl’s Path2D for the girl (long hair), replace the skirt with blue plastic cylindrical legs＋spherical knee joints, and add ball joints at the shoulders—for that “toy figurine” jointed look.
RIG’s cat body is a polyline, so plastic shading will expose its corners: apply `RIG.smooth(K.bodyPts)` before shading. Draw the tabby stripes with `filter: blur(2px)` to make soft stripes that look “printed beneath the plastic.”

## Scene
- Wall: radial gradient `#7dbcb9 → #64a6a6 → #3f8285`, with the light source at the window’s position; offset the window’s projected shadow down and right with `blur(10px)`.
- Outside the window: a pink-purple gradient sky (`#a24cc4 → #df62ae → #f5a08a → #f8c070`), two layers of mountains, with a 28×26 pink wireframe grid over the mountains (early CG wireframe terrain), and jagged triangular snowcaps.
- **Floor**: pixel-by-pixel perspective checkerboard, vanishing point (960,480), `X=(x-960)/dy, Z=1/dy`, cell sizes TX=0.27, TZ=0.00029, 2×2 supersampling for antialiasing, with 35% fog within 140px of the wall. Cache it; the entire scene takes 53ms on cold start.
- **Reflections**: draw the object layer (chair/table/girl/cat) onto an offscreen layer, mirror it with `translate(0, 2*906); scale(1,-1)`, and draw it into the floor’s clipping region with `globalAlpha .34`; mirror each prop around its own ground-contact line (cone 780, purple ring 846, chrome sphere 800), and **draw onto a separate layer first, then apply transparency to the whole layer**—otherwise, the purple ring’s 140 small spheres will each composite at .34 and become opaque.
- Glass table: translucent green ellipse＋thick rim＋white outline, with a diagonal reflection sliding across at 260px per second.

## Small Loops (Must Be Visible Within 0.23s)
- Purple ring: arrange 140 spheres around a ring, rotating about the vertical axis at 7 rad/s, tilted 0.35, and draw in depth order (first draw a dark purple base layer to connect the spheres into a tube, then add radial highlights to each sphere). It rotates 1.6 rad in 0.23s, turning from front-facing to side-on—a very obvious change.
- Chrome sphere: compute a per-pixel environment map every frame (reflection vector pointing down→checkerboard, pointing up→pink-purple sky＋a strip of window light), translating the checkerboard’s u coordinate by `t*4.5`＝rotation; brighten the Fresnel rim. Diameter 104px, <2ms per frame.
- Lens flare (`lighter`): a 170px sun-core glow pulses ±8% at 23 rad/s; 12 starburst rays rotate at 1.6 rad/s; a 960px horizontal light streak; 5 ghosts (circles＋hexagons) arranged along the “sun→image centre” line, sliding with `sin(t*5)*0.03`.
- Green cat-eye glow: `lighter` radial gradient with radius 46px, pulsing ±25% at 18 rad/s.
- Cup lifting (choreo.cup), tail swishing, blinking, and steam continue as usual.

## Pitfalls
- The wireframe transition calculates and caches edges from the first frame in which the new scene appears (`once('edges')`), so the frame at lt≈0 must be complete—do not leave lt=0 blank or fade it in.
- Performance: warm frames 23ms, cold start 53ms.