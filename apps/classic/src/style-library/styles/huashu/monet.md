<!-- Monet Impressionism from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/28_monet.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# Monet Impressionism

> Source: Migration Test C (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was consolidated and then migrated to `scripts/engine/scenes/28_monet.js`.

Filename during testing: `scenes/k2_monet.js` (176 lines). Approximately 105ms per frame, 30% frame difference (mainly from water-surface boiling).

**Composition**: Wall = Orangerie-style water-lily mural (water covering the entire surface); window = green Japanese bridge (arched bridge + wisteria + pond water); green Giverny shutters flank the window; a girl sits in front of the mural.

**Pipeline (09 benchmark structure)**
1. Base painting `moBase`, redrawn every frame because the water lilies drift and the willow reflections sway.
   - Water: vertical gradient `#b9c7e6→#8fa6d6→#6c84bf→#5a72a8`, plus 4 patches of pale pink-yellow reflected skylight.
   - Willow reflections: 5 vertical bands, with edges oscillating horizontally by `sin(0.03y−3.2t+k)·14`.
   - Water lilies: 10 clusters, approximately 100 notched ellipses in total (rx 38–78, ry 12–21), 40% with pink/white flowers.
2. Brushwork in 4 passes:
   - Water: cell 9, len 34, w 6.5, **horizontal** angle≈0±0.06, boil 6.
   - Window view: cell 6, len 13, w 4.5, diagonal strokes in the upper half and horizontal strokes in the lower half, boil 6.
   - Floor: cell 12, len 34, w 8, **boil 0**.
   - Window frame/shutters: cell 6, one vertical and one horizontal pass, boil 0.
   - All passes use outline 0 (no outlines in Impressionism).
3. **Bridge on a separate layer**: In the base painting, first lay in a dark tree-shade backing `#24452a` behind the bridge; paint the bridge itself with a thick (20px) `#3f8a62` underlay and bright `#8fdcae` lines. Use cell 5 and a 5-colour pale blue-green palette for the brushwork. Without this, the foliage palette swallows the bridge, making it completely invisible.
4. Regional palettes:
   - Water `#5b6fb5 #7d8fd0 #9db5e0 #6aa0a8 #b7a6d8 #d9c8e8 #8fb8a8 #a6c4e8 #c8b0d8` (mix .45)
   - Leaves `#5f8f4a #7fae5a #3f6f4a #9cc070 #6f9a7a #b4cc78`
   - Pink `#f0a0b8 #f7d0dc #fff2f4 #e88aa0`
   - Floor `#c69a6a #b07a5a #d8b08a #9a6a7a #8a7aa8 #e0bc90`
5. Character: flat colours in fill mode → fine source-atop brushwork (cell 6, len 12, sampling colours for the white dress from `#fbf8f2 #e4e0f6 #cfd2ee #f8ecd0 #d8e8f2`) → **coloured shadows**: overlay a linear gradient with warm yellow α.22 on the lit side and purple α.32 on the shadow side (source-atop) → add only the facial features, using fine `#5a4f8a` lines.

**Motif Animation**
- **Shimmering highlights on the water**: 160 short, bright horizontal strokes (`#fffbe8 #fdf0d0 #f8e0ec #e8f4ff`). Brightness `clamp(sin(t·(5..11)+φ)·sin(2.3t+i))`, jumping horizontally ±5px at 10fps.
- Water lilies drift by `x+sin(1.3t+φ)·7+6t`, willow reflections oscillate, and 3 ripples expand and fade (dashed ellipses with ry=rx·0.22).
- Wisteria: 12 hanging flower clusters, each with 9 pale purple dots decreasing in size, swaying by `sin(2.4t+0.9i)·8`. The straw hat’s blue ribbon flutters.

**Character**: 1899 white summer dress, high collar, puff sleeves (ellipses at the shoulders), pale blue sash, RIG straw hat painted `#ecd28a`.
**Pitfalls**
- Full-screen boiling at 6fps produced a 47% frame difference, filling the screen with noise.
- The first version of the wisteria used thick lines and looked like smooth pills; changed to rows of dots.
- The counter is hard to read against the brushwork background; add a creamy-white halo with blur 18.

---