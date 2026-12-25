<!-- Dunhuang Murals (Mogao Caves · High Tang) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/20_dunhuang.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Dunhuang Murals (Mogao Caves · High Tang)

> Source: Transfer Test A (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/20_dunhuang.js`.

Experimental filename: `scenes/04_dunhuang.js` (215 lines). 0.45↔0.9s was 6.6%; median between adjacent frames was 1.98%.

**Pipeline**
Earthen-red plaster ground (cached): `P.texture #a5452f`, dark `#7a3020`, with sparse faded floral medallions, a scrolling-vine border at the top + triangular hanging drapery (alternating blue, green, white, and red + gold beads) → window = azurite-blue sky: auspicious clouds, flying apsara → scrolling-vine window frame → lotus-tiled floor (cached) → low table with a cusped apron, oil lamp → cat → young woman (Tang-dynasty donor) → steam curls → falling celestial flowers → overlay.

**Lines and Colours**
- Iron-wire outlines: uniform 2.6px width, colour `#5a2414`. Use the redder `#8a3a24` for faces.
- Mineral colours: earthen red `#a5452f`, malachite green `#3f8f6e / #6ab08e`, azurite blue `#2f5f8f / #5a86b0`, white `#ecdfc4`, gold `#d8b05a`.

**Tang Clothing**
- Striped skirt: red base with slanted trapezoidal green stripes, one every 44px, fanning outward along x toward the hem.
- Azurite-blue short jacket, white crossed collar, high-waisted red sash.
- High bun: stack two ellipses above headTop, then add a gold hairpin and three floral hair ornaments.
- Facial makeup: huadian (a four-petalled red flower on the forehead), xiehong (a red arc at each temple), dotted lips, moth-antenna eyebrows.
- The tea bowl is Yue-kiln celadon.

**Silk Shawl `shawl(pts,w)`**
- Travelling-wave point sequence → ribbon, with white dashed floral detailing and red dots.
- Rear section: `x = back + 230q + 64q·sin(4.2q − 5.5t)`, with the final 30% sweeping upward.
- Front section wraps around the arm and hangs down.
- Pitfall: the first version had only 18–34px of horizontal sway and was nearly vertical, making it look like a chair's upright post. Horizontal displacement must exceed 200px, with an upturned end, to read as floating silk.

**Flying Apsara**
- Reclining horizontally, facing left, at 1.35 times scale, flying across the window at 300px/s.
- Three ribbons use travelling waves. One curves from the shoulder over the head before streaming behind the body; this broad arc is the apsara's most distinctive shape.
- Halo, hair bun, and a flower tray held aloft.
- Auspicious clouds consist of rounded clusters + tapering cloud tails, drifting at 40–76px/s.

**Overlay (Ageing)**
- Fade the whole image with `saturation` blending at α.3, then multiply a pale earthen texture at α.5.
- Per-pixel flaking: where `fbm(x·.0032)+0.12·noise(x·.03) > 0.3`, expose the pale plaster ground `#d8c6a2`; 0.28–0.3 forms the dark outline along flaked edges.
- Set protected areas around both faces, with no flaking.
- 500 random-walk cracks, plus a soot gradient over the top 380px.
- Pitfalls:
  - At a flaking-noise frequency of .006, the screen filled with sesame-like speckles that looked like stains. Reducing it to .0032 and raising the threshold produced distinct patches of flaking.
  - In the final version, both the cat (380–720, 530–920) and the young woman (1070–1530, 240–950) were protected, leaving only the background to flake.
  - Reduce xiehong α to .32; otherwise it looks like a scar.
  - The apsara's halo was initially a solid green disc that read as a “swim ring”; change it to α.28 translucency with a fine outline.
  - Using `#c8843a` for the cat turned it brownish-yellow under the fading overlay, so change it to `#e08a3a`; also add `look: sin(2.6t)` for head turns and increase breathing by 2.5 times, otherwise only the tail moves throughout the sequence.

**Motif Animation**
- Celestial flowers: 30 four-petalled flowers, rotating and flipping as they fall.
- Oil lamp: flame flicker `1+0.12sin(17t)+0.08sin(29t)`, plus a glow.
- Paint flakes: 10 flakes detach from peeling edges, flip, and fall along parabolic paths.
- The small bell on the cat's collar swings.