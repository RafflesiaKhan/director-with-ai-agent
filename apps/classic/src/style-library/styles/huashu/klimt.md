<!-- Klimt’s Golden Phase (1907) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/18_klimt.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Klimt’s Golden Phase (1907)

> Source: Migration Test A (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/18_klimt.js`.

The filename during testing was `scenes/02_klimt.js` (223 lines). The difference at 0.45↔0.9s was 32.9% (mainly from the light sweep), and the median adjacent-frame difference was 0.40%, but 14 of the 48 pairs were almost static (see ②-2).

**Pipeline**
Gold-leaf wall (cached) → gold-dust four-point star twinkles (lighter) → pointillist window view of *Birch Forest* → black-and-white checkerboard gold frame → floral carpet floor → Hoffmann black-and-white checkerboard table → diagonal light sweep (drawn before the characters, so they naturally occlude it) → cat → girl’s golden robe (pattern layer masked to the silhouette with source-in) → realistic face and hands → flower crown → golden sleeves, golden cup → golden steam.

**Gold Leaf**
- Per pixel: `f = 0.5 + fbm(x·.004)·0.55 + noise(x·.003, y·.08)·0.5 ± 0.05`, interpolating between `[120,78,18]→[196,148,52]→[246,216,128]`.
- Draw extremely faint square seams every 96px to suggest individually applied sheets of gold leaf.
- Wall: gold leaf × an enlarged 480×270 small fbm image using multiply (mottled brown-gold, like the background of *The Kiss*), then scatter 9000 particles of gold and dark dust.

**Patterns (Golden Robe)**
- 150 random points, divided into four types:
  - Three-colour concentric circles (30%): red-white-blue, blue-gold-red, purple-white-gold;
  - Gold spirals on dark brown grounds (32%), each rotating at ±3rad/s;
  - Horus-style eye motifs (22%), blinking in turn: closed when `sin(2.2t+φ)>0.86`;
  - Clusters of white dots + red hearts (16%).
- The hem also has 60 tall black-and-white rectangular blocks with gold outlines—the visual language of the man’s robe in *The Kiss*.
- **Flat ornament versus a realistic face**: use radial gradients to give the face and hands volume (highlight `#fbe8da` → `#f0cfb8` → `#d8a88c` → edge `#b88068`), with soft blush and eye-socket shadows, and only a faint 1.2px outline. The golden robe has a 3px dark outline. This contrast is quintessential Klimt.

**Other Details**
- Window view of *Birch Forest*: 2600 elliptical dots in autumn-leaf colours, 6 birch trunks with black markings; 14 falling leaves flip as they descend.
- Floral carpet: 260 concentric-circle flowers, larger toward the foreground (6→20px), nodding by `sin(4.2t+φ)·0.18r`.
- Light sweep: a 520px-wide bright band with α.24, sheared with `transform(1,0,−0.45,1)`, using lighter, sweeping at **constant speed** from −200 to 2300 in 1.15 seconds.
- Gold dust: 420 particles, producing four-point stars when `sin(t·sp+φ)>0.55`. The stars in the first version were too large and looked like Christmas decorations, so the radius was changed from `s·(1+2.2a)` to `s·(0.6+1.1a)`.

**Pitfalls**
- Applying `source-in` to each pattern individually clears the others; see ②-7.
- At α .38, the light sweep looked like lens flare; reduced to .24.
- The first version had static stretches between adjacent frames: blinking was intermittent, and the light sweep was a soft gradient. After adding three things, static frame pairs dropped from 20/36 to 0/36:
  - 34 gold-leaf fragments flipping as they drift down (150px/s, square and circular pieces, gold gradients);
  - Gold dust floating upward at 26px/s;
  - Flower nodding amplitude increased from 0.18 to 0.35.
- In the first version, the cat’s gold spirals also covered its face. Review feedback said it “looked like a rash,” so they were restricted to the body and reduced to 46.