<!-- 1924 Russian Constructivist Poster (Rodchenko / Lissitzky) from huashu-art-motion by alchaincyf (花叔), https://github.com/alchaincyf/huashu-art-motion/blob/ca7faa69ef7fd4e811a097ed4363d04810767157/references/风格配方/22_constructivism.md. MIT (https://opensource.org/license/mit). Translated from Chinese by an earlier run. -->

# 1924 Russian Constructivist Poster (Rodchenko / Lissitzky)

> Source: Migration Test B (implemented by an independent agent with read-only access to the skill, 2026-10-04). The scene code was integrated and then migrated to `scripts/engine/scenes/22_constructivism.js`.

Filename during testing: `scenes/c1_constructivism.js` (approximately 175 lines). Median frame time 5ms; frame difference 3.6%.

**Pipeline**
1. Fully cached background `cs_bg`: aged cream paper (`P.texture` `#e9dfc4`, dark `#d9c9a4`) → left-side diagonal black bar (rotate −0.5), red square (rotate 0.26), 5 rows of black “body text” bars → thin diagonal lines on the right, red dot, geometric lettering “ЧАЙ” stacked vertically inside a black vertical bar → large black circle behind the character’s head (center (1330,395), r 215) → sloping red ground (0,905)→(1920,856), with a 12px black line along its upper edge → window → black table (red edge, diagonal brace) → black block stool.
2. **Window = photo collage**: first draw a grayscale “photograph” offscreen (sky gradient `#5e5e5e→#e8e8e8`, radial white clouds, dark factory silhouettes, smokestacks), then apply `halftone()` (cell 7, gain 0.8); draw the Shukhov Tower in crisp black lines over the halftone (five hyperboloid sections, each with two sets of 18 straight ruling lines, phase offset ±1.1rad, omitting rear lines where sin<−0.2). This is precisely a “photograph + hand drawing” collage.
3. **Skin = halftone photograph**: first draw grayscale gradients for the face, neck, and hands (bright in front, dark behind, `#fafafa→#9c9c9c`) offscreen, then apply halftoning (cell 4.6, gain 0.74, 45°). Place cream beneath the dots, first outlining the perimeter with a 7px `#fbf7ea` stroke: this ring is the white edge of a cut-out photograph. Add facial features with crisp black strokes and hand-color the lips red. Clothing consists entirely of flat cut-paper shapes + 3px black outlines; shadows use `shadeDots()`, which places halftone dots within the paths according to a function.

**Key Functions**
- `halftone(c, src, bx,by,bw,bh, cell, col, gain, ang=π/4)`: sample src grayscale on a rotated grid, dot diameter = cell·gain·√(1−L), placing dots only where alpha>128. **Combine all dots into a single path and fill only once**. Approximately 3000 dots for the face, taking <2ms.
- Geometric Cyrillic lettering: 5×7 modules, with each letter made of several rectangles or polygons (the diagonal stroke in Й is a quadrilateral, and the breve is a small rectangle above it). **Fill each component separately**.

**Motif Animation**
- Lissitzky’s red wedge pierces the black circle: its tip moves back and forth along a 0.34rad axis, `70·(0.5−0.5cos(2π·1.6·lt))`.
- Red dashed ring outside the black circle: dash [46,22], `lineDashOffset = −260·lt`.
- Radio waves at the tower’s top: 4 red arcs, `r = 18 + ((1.4lt + k/4) mod 1)·230`, with α and line width decaying with phase.
- Ground slogan “ПЕЙТЕ ЧАЙ!”: stamped in letter by letter (the kth letter starts at 0.045k seconds, shrinking from 1.5 times scale to 1 within 0.12s), after which the entire row bounces in a wave, `−10·max(0, sin(11lt − 0.8k))`; every 4th letter is black.
- The headscarf’s two tails sway gently with `sin(9lt)·6`; steam above the cup consists of three rising black zigzag lines.

**Character**: a Komsomol girl—red headscarf (13 points in head-local coordinates, front edge moved back to reveal golden bangs, tied behind the neck with two triangular tails), white blouse + red neckerchief triangle + red cuffs, dark gray long skirt (halftone shadows). The cat uses cut-paper orange `#e2741c` + cream, 10px black stripes, a dashed stroke on the tail for tabby markings, and vertical rectangular pupils.

**Palette**: paper `#e9dfc4`; red `#c8231c`／`#8f1711`; black `#151311`; cream `#f4ecd6`; golden hair `#e3b03e`／`#a87a1c`; cat orange `#e2741c`.

**Pitfalls**
- The first version placed the breve of “Й” above the letter grid (y=−1.7u): in the vertical lettering it was covered by the preceding letter, and in the ground slogan it was covered by the skirt, causing reviewers to read “ЧАИ”. Changed to fit the entire letter within 7 cells (moving the И portion down 1.7 cells), and changed the slogan to render over the character (poster lettering overlaps the figure).
- The first version of “А” combined two oppositely directed diagonal legs + a crossbar in one path; overlapping regions canceled under nonzero, making the vertical letter read as “В”. Changed to filling each component separately.
- The first version placed the ground slogan’s baseline at y=1060, cutting off the lower halves of the letters. Position using the letter center with `translate(x, 990)`.
- The first version’s shadow below the cheekbone was too heavy, resembling a beard after halftoning. Shadow α in the grayscale source needs to be half as strong as for flat-color rendering.

**Further Improvements**: a more characteristic Rodchenko motif is “a photographic figure + a megaphone-shaped cone of text.” The steam could be replaced with a cone of red and black wedge-shaped lettering radiating from the cup’s rim.

---