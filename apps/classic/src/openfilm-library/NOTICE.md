# OpenFilm library items

`data/`, `pages/` and `public/openfilm/` hold a fixed copy of items published by OpenFilm
itself (https://openfilm.dev, https://github.com/openfilm/openfilm). Each item keeps its own
licence in `data/`: emoji are MIT, the rest are marked CC0-1.0 by the publisher.

- Emoji pictures are Microsoft Fluent Emoji, © Microsoft Corporation, MIT. See
  [FLUENT-EMOJI-LICENSE.txt](FLUENT-EMOJI-LICENSE.txt).
- Text motion values follow OpenFilm's own text page (CC0).
- Sounds, music, emoji and preview videos are not in this repository. They are downloaded from
  OpenFilm's site when used, checked against the SHA-256 in `data/`, and kept in the workspace.

Update with `bun scripts/import-openfilm-library.ts`. Read the list of changes it prints and look
at any new or changed page before committing: pages are code that runs when a clip is made.
Never add packs from other publishers without checking where their files come from.
