# Overlay blocks

`hw-title.html`, `yt-prism-title.html`, `hw-text-cloud.html` and `lt-soft-pill.html` are
blocks from the HyperFrames registry (https://github.com/heygen-com/hyperframes),
Apache License 2.0, installed with `hyperframes@0.10.2 add` on 6 December 2026.

OpenCut changed them (plan 29 · E6) so the app can render cards and callouts:

- The frame size, length and text are the placeholders `__WIDTH__`, `__HEIGHT__`,
  `__SECONDS__` and `__TEXT__`, filled by `src/hyperframes/overlays.ts`.
- Titles shrink to fit 86% of the frame width; in a vertical frame cards and callouts
  sit in its upper part, and the speech bubble is sized from the frame's short side.
- A short `hw-text-cloud` or `lt-soft-pill` builds in faster, so its text shows by about 40% of its length.
- `lt-soft-pill` shows one line (no role line), is scaled up in a vertical frame, and
  its exit follows the length instead of a fixed 4.8 s.
- `hw-title`'s sweep timing follows the length, and its white text has a dark outline.

`assets/fonts/Caveat-700-latin.woff2` is Caveat by Pablo Impallari, SIL Open Font
License 1.1, as shipped with the `hw-title` and `hw-text-cloud` blocks.
