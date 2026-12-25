<!-- Hopper American Realism (Hard-Edged Light) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/24_hopper.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Hopper American Realism (Hard-Edged Light)

> Source: Transfer Test B (implemented by an independent agent reading only the skill, 2026-10-04). The scene code was consolidated and then migrated to `scripts/engine/scenes/24_hopper.js`.

Filename during testing: `scenes/c3_hopper.js` (about 150 lines). Median frame time 13ms (first frame 54ms); frame difference 6.0%.

**Core technique: “dual-version clipping”**: The same `room(g, K)` function renders two cached images with two palettes—a shadow version `SH` (cool green walls `#5d8679`, dark floor `#5b3d2b`) and a lit version `LT` (warm yellow walls `#efcf8f`, bright floor `#c98b52`). Each frame draws the shadow version first, then clips the lit version into a moving polygon of light. The light–shadow boundary is inherently hard-edged, and the entire shape can translate. The same applies to the figure and furniture: draw `girl(c, K, G)` once in shadow colours, then draw it again in lit colours, clipped to the diagonal band of light.

**Light-patch geometry** (dx = 30 − 95·easeInOut(lt/1.25), moving left about 95px over 1.2s)
- Wall light patch WP: (1420+dx, 250) → (1920, 470) → (1920, 730) → (1420+dx, 730)
- Floor light patch FP: joins the bottom of the wall light patch and spreads down and to the right
- Figure light band OP: its left edge runs from (1345+dx, 0) to (1185+dx, 1080). Along this segment, the light edge sweeps across the girl's face, taking it from half in shadow to fully lit
- Window-mullion shadows: a vertical strip 24px wide ＋ a diagonal strip parallel to the upper edge of the light patch
- **The figure's cast shadow on the wall** = translate the figure's silhouette by (+150, +18), draw it onto an offscreen canvas, use `source-in` to fill it with the shadow base image, then draw it back into the light-patch region. This reveals the shadow-coloured wall within the light patch, synchronized with the figure's pose.

**Motif animation**: Slowly moving light patches (the core); outside the window, a barber pole on the red-brick building across the street (a tribute to *Early Sunday Morning*), with red and blue diagonal stripes moving upward at 60px/s; a roller-blind cord swaying gently by `sin(4.2lt)·0.07rad`; 26 floating dust motes in the light band (visible only to the right of the light edge); rising steam.

**Texture**: Oil-paint drag marks use mainly vertically stretched fbm (x·0.06, y·0.006), with diagonal marks as a secondary component, generated at 1/4 resolution and then enlarged, `soft-light` α 0.2. Outside the window, add a 10px hard shadow on the right side of each window opening, with roller blinds lowered to different heights (0.25–0.7)—a characteristic Hopper detail.

**Palette**: Shadow walls `#5d8679`, wainscoting `#4b6d63`, floor `#5b3d2b`; lit walls `#efcf8f`, wainscoting `#d8ad68`, floor `#c98b52`; dress in shadow `#7a2c2a` / lit `#cc4a3c`; blonde hair in shadow `#a8893f` / lit `#f3d67e`; brick `#b4553a`.

**Pitfalls**
- The first version used horizontal fbm for brush marks, α 0.35, making the walls look like rippled marble. Hopper's walls are flat; brush marks should be barely perceptible.
- While editing, a comment was inserted into the middle of a line, commenting out the remaining code on that line (watch for this when doing batch replacements in Python).

**Characters**: The first version had an updo ＋ a long red dress; the review said, “She looks like an adult woman, not recognizably 17.” Switching to loose shoulder-length hair (`hair:'long'`) ＋ a blue hair ribbon made her look younger. Use a smooth ellipse for the cat's white chest, with shadow white `#dcd6c8` (the first version's `#c4bdac` read as a grey-and-white cat).

**Still room for improvement**: The cat remains in shadow throughout and is rather dark (a trade-off in favour of loneliness). A small patch of light from the rear window could also fall on the cat.

---