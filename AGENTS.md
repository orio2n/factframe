# Instructions for coding agents

These notes are for agents (Claude Code, Codex, Cursor and others) working **on the factframe code**. To **use** factframe to make infographics, read `skills/factframe/SKILL.md` instead.

## The project in one paragraph

A JSON spec (sources, facts, slides made of blocks) is compiled to one HTML page (`src/compile.js`), opened in Chromium, checked (`src/lint/dom.js`) and exported (`src/pipeline.js`, `src/export/`). Every number on a slide comes from a fact, and every fact from a source: a table cell, a located value in a publication, or a formula. That traceability is the point of the project; never add a path that prints a number without a fact behind it.

## Rules

- Everything in the repository is in English.
- Examples, templates and tests only use fictional data, labeled as fictional.
- Run `npm test` before you finish. Tests that need a browser are skipped with `FACTFRAME_SKIP_BROWSER=1`, but run them when you touch rendering.
- When you change rendering (blocks, CSS, typography, exports), render the affected examples and look at the PNGs, and at the SVG or PowerPoint output when you touch `src/export/`. The linter does not judge whether a slide looks right.
- Sizes in `src/styles.css` are in `em`, relative to the slide font size; colors come from the brand variables.
- Draw decorations with real elements, not pseudo-elements: the exports redraw the page from its elements.
- A new block declares all its props (the linter rejects unknown ones), is documented in `skills/factframe/reference.md`, and `npm run schema` regenerates `schema/spec.schema.json`.
- Linter messages say what is wrong and how to fix it, in one sentence each (`message` and `hint`).
- The plugin's commands (`skills/<command>/SKILL.md`) build on `skills/factframe/`: when a CLI command or option changes, update the commands that use it.
- Keep dependencies few; check that their license is compatible with Apache 2.0 and list them in `CREDITS.md`.

## Where things are

See the table in `CONTRIBUTING.md`.
