<!-- Gothic Illuminated Manuscript from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/05_gothic.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Gothic Illuminated Manuscript

11–22ms per frame (median 12ms). Build the static layer + gold-leaf mask once in `init()`.

## Pipeline
1. Static layer `goth_static` (cached): parchment → gold leaf → diamond embossing → gables, pinnacles, side columns → pointed-arch windows and stained glass → table, throne → Latin text panel → little marginal knight.
2. Gold-leaf mask `goth_mask`: calculate “goldness” pixel by pixel from the static layer using `clamp((r-b-70)/50)·clamp((g-b-30)/40)·clamp((r-140)/40)`, and use the result as alpha. Parchment (236,223,194) has an r−b of only 42, so it is excluded; the pink band also has a high b value and is excluded. **Do not redraw the gold shapes to make the mask**. Every gold area will automatically catch the sweeping highlight: background, initial letters, gold balls, gable finials.
3. Draw each frame in this order: stained-glass shimmer → diagonal highlight → four-pointed stars where the highlight passes → vine ornament → snail → running mouse → cat → maiden → grain.

## Gold-Leaf Texture (the Required “Fine Texture + Highlights”)
- Per-pixel shading: `f = 0.52 + fbm(x·.0035)·0.42 + horizontal polishing grain noise(x·.004, y·.09)·0.5 + upper-left lighting + grain±0.05`, then interpolate between goldLo #9c6a1a / gold #d9a63a / goldHi #f8de86. The polishing grain’s y frequency is more than 20 times its x frequency, creating a horizontal brushed-metal appearance.
- Diamond grid: 46px spacing, with two families of diagonal lines (constant x+y and x−y). Draw each line twice: a dark line, then a bright line offset by 1.2px, making it look engraved into the gold. Emboss 4 dots in each diamond’s center, bright at the upper left and dark at the lower right.
- Draw extremely faint rectangular seams every 118×125px to imitate individually applied sheets of gold leaf.
- Diagonal highlight: first draw a linear-gradient band on a 920px-wide scratch canvas, with slope K=0.45 (“/” direction). Multiply it by the mask using `destination-in`, then composite it back onto the image using `lighter`, α0.62. **Move at a constant speed** `x = lerp(150,1650,(lt-0.08)/1.15)`. The initial version used inOut easing, but by 0.9s the highlight had already swept out of the gold area and was not visible on the maiden; after switching to constant speed, it reaches the window at 0.3s and passes directly over the maiden at 0.9s. For the halo and 11 fixed points, use `|u − sweepX| < 70` to trigger four-pointed star flashes as the highlight passes.

## Motif Animation (Visible Throughout the 0.25–1.4s Window)
- Vines: two stems with about 120 points each; add a sway of `sin(t·2.1+i·.09)·2.5` to each point. Every 3–5 points, attach a three-lobed ivy leaf (alternating blue/red/gold) or a gold ball with 3 tendrils. Swing the leaves around their attachment points by `sin(t·3.1+k·1.7)·0.28`. The first version used a leaf scale of 0.85, which was too small and sparse; changing it to 1.05–1.45 brought the density closer to the reference clip.
- Stained glass: 26 random points; illuminate a white radial glow when `sin(t·5+h·40) > 0.6`.
- The cat raises one front paw, holding a mouse by its tail. The mouse swings like a pendulum by `0.32·sin(t·5.5)`, its little legs kicking wildly. The snail crawls left at 62px/s, its tentacles swaying; the mouse beneath the text panel runs 360px during 0.12–1.17s, its legs swinging at 40 radians per second.
- The maiden raises a gold cup according to the shared choreography, with a four-pointed star twinkling on its rim and fine ink lines for the steam above it.

## Characters
- Draw the maiden directly from the Path2D shapes in `RIG.girl`, in the required order; **do not call `RIG.drawGirl`**, for two reasons: drawGirl always produces a handled mug, and the cloak and halo need to be inserted between specific layers. Drawing order: halo (centered on headC with an offset of (16,−22), r=114, a red ring plus 36 embossed dots) → long, wavy gold hair → red robe (fine vertical gold stripes every 20px, with a gold border along the hem) → blue cloak (anchored to nape/back, with gold edging) → head → gold chalice.
- Make the cat a manuscript-style “human-faced cat”: a cream-colored oval face, almond eyes with pupils pushed to the right to give the maiden a sidelong glance, thick upper eyelids, raised eyebrows, downturned mouth corners, and rosy cheeks. Use only `legs[0]`; draw the other front leg in a raised pose yourself using `RIG.limb`.
- Use UnifrakturMaguntia 44px for the Latin body text. At 50px, “cum poculo suo” gets pushed beyond the right edge of the image. Render sentence-opening Cattus/Nemo/Mus in vermilion, following the medieval practice of rubrication.

## Pitfalls
- The scratchpad is shared with authors working on other periods, and `check.py` was overwritten by someone else once. Put self-check scripts in your own subdirectory.
- Using lt=0 as the baseline for motion-difference images introduces contamination from the engine’s camera jolt during the first 20 frames (1.03 scale). Use lt≥0.35 for the baseline.

## v2 Adjustments
Vine sway amplitude ×2, leaf swing 0.42; 40 stained-glass sparkle points; gold-leaf highlight α0.85, with a wider highlight band. Frame difference during the stationary segment 1.10 → 1.32 (reference clip 1.64).