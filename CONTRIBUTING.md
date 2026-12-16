# Contributing to factframe

Thanks for helping. factframe turns a JSON spec into infographics where every figure is tied to its source and checked before export. Contributions of any size are welcome: a bug report, a new block, a typography preset, a template, a fix in the docs.

## Ground rules

- **Every figure has a source.** Examples, templates and tests never show an invented number as if it were real: label fictional data as fictional, in the source title and on the slide.
- **Everything in the repository is in English**: code, comments, messages, docs, examples and tests.
- **Look at what you render.** The linter checks figures, overflow and contrast, not whether a slide looks right. Before opening a pull request that changes rendering, render the examples and look at the PNGs.
- Be kind. This project follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Getting started

Requirements: Node.js 20.11 or later, and a Chromium browser (Playwright's, or Chrome or Edge installed on the machine).

```bash
git clone https://github.com/orio2n/factframe.git
cd factframe
npm install
npx playwright install chromium   # only if Chrome or Edge is not installed
npm test
```

Useful commands while working:

```bash
node bin/factframe.js studio examples/hybrid-work-survey/infographic.json    # visual editor and live preview
node bin/factframe.js render examples/hybrid-work-survey/infographic.json    # PNG, PDF, HTML, source notes
node bin/factframe.js render examples/catalog/infographic.json --svg --pptx  # editable exports
node scripts/typography-specimens.js                                         # docs/typography/*.png
node scripts/showcase.js                                                     # docs/showcase.png, logo.png, studio.png
```

`FACTFRAME_SKIP_BROWSER=1 npm test` skips the tests that launch a browser; `FACTFRAME_CHROME=<path>` forces a browser executable.

## How the code is organized

| Path | What it does |
|---|---|
| `src/compile.js` | Reads a spec, resolves sources and facts, renders blocks to one HTML page, collects static issues |
| `src/sources.js`, `src/facts.js` | Tables (CSV, XLSX, online, Google Sheets, embedded) and figures (cells, values with locators, formulas) |
| `src/blocks/` | One file per family of blocks; each block declares its props, which the linter checks |
| `src/styles.css`, `src/typography.js`, `src/brand.js` | Layout, typography presets and bundled fonts, brand kits |
| `src/lint/dom.js` | Checks that need the rendered page: overflow, contrast, font size, density, overlapping labels |
| `src/pipeline.js` | Opens the page in Chromium, runs the checks, exports PNG, PDF, HTML, SVG, PowerPoint and source notes |
| `src/export/` | Reads the laid-out page back as a scene, then draws it as SVG or PowerPoint |
| `src/preview.js`, `src/studio/` | The studio: a local server that re-renders on every save, and the editor page (`app.js`, `app.css`) that edits the spec through small operations (`edit.js`) |
| `src/mcp.js` | The MCP server for Claude and other agents |
| `skills/factframe/` | The agent skill: how to write a spec, choose blocks and fix linter findings |
| `skills/<command>/` | The plugin's commands (`/factframe:carousel`, `/factframe:check`…): one task each, built on the main skill |
| `src/init.js`, `src/brand-kit.js` | Templates (built-in, personal, project: `init`, `template save`) and brand kits generated from one color |
| `templates/`, `examples/` | Starting points for `factframe init`, and examples used in the docs and tests |

## Adding a block

1. Write it in `src/blocks/` with a `type`, a `description`, its `props` (with `desc`, and `required` where needed) and a `render(props, ctx)` function. Read figures through `ctx.fact()`, `ctx.items()` and `ctx.text()` so they stay traced to their source; never print a number you did not get from a fact.
2. Register it in `src/blocks/index.js`, and style it in `src/styles.css` (sizes in `em`, colors from the brand variables).
3. Draw decorations with real elements, not `::before` or `::after`: the SVG and PowerPoint exports can only redraw real elements.
4. Add it to `examples/catalog/infographic.json`, to the block table in `skills/factframe/reference.md` and to the README, and run `npm run schema` to update the JSON Schema (a test fails until you do).
5. Add tests: what the linter must catch for this block, and that it fits every format without overflow.

## Pull requests

- Keep each pull request to one change, and say in the description what it changes for users.
- Run `npm test` and render the examples that your change affects.
- Add a line to `CHANGELOG.md` under "Unreleased".
- New dependencies need a reason and a license compatible with Apache 2.0; list them in `CREDITS.md`.

## Reporting bugs and ideas

Open an issue with the spec that shows the problem (or a reduced version of it), the command you ran and what you expected. For a security problem, follow [SECURITY.md](SECURITY.md) instead.

By contributing, you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).
