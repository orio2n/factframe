# factframe

**Infographics where every figure can be checked.**

factframe turns a JSON description (sources, figures, slides) into infographics ready to publish: LinkedIn carousel, square post, story, 16:9 slide or A4. Every figure shown is read from its Excel or CSV cell, or tied to the exact page of a publication. Before export, a linter checks the figures, the sources, text overflow and contrast.

It is the still-image counterpart of HyperFrames: built so that an agent such as Claude writes the content, while the tool guarantees accuracy, consistent rendering and the right format.

| | | |
|---|---|---|
| ![Cover](docs/example-cover.png) | ![Line chart](docs/example-line.png) | ![Comparison](docs/example-comparison.png) |

*Slides from the example carousel (`examples/hybrid-work-survey`). Fictional data.*

## Why

Models that "draw" an infographic often make up the numbers. Claude can already write an infographic in HTML, but nothing guarantees that its figures match the source. factframe splits the two jobs:

- **the agent** chooses the message, the structure and the blocks;
- **factframe** reads the values at the source, formats them, lays them out, checks and exports. A figure without a source blocks the export.

## Getting started

```bash
npm install
node bin/factframe.js render examples/hybrid-work-survey/infographic.json
```

To start your own, copy a template, replace its example data and texts, then render:

```bash
node bin/factframe.js init my-carousel --template carousel
node bin/factframe.js render my-carousel/infographic.json
```

The files land in `examples/hybrid-work-survey/out/`: one PNG per slide, a PDF (the format LinkedIn expects for a carousel), the HTML, and **source notes** listing every figure shown with its exact value and its cell.

Rendering uses Chromium: Playwright's own if installed, otherwise Chrome or Edge. Failing that: `npx playwright install chromium`.

## Commands

```bash
factframe init <folder>        # start from a template (--template carousel | post | report)
factframe render <spec.json>   # check, then export (PNG, PDF, HTML, source notes)
factframe lint <spec.json>     # check only; --json for agents, --static without a browser
factframe blocks               # block catalogue and properties
factframe typography           # typography presets and bundled fonts
factframe templates            # templates available to init
factframe formats              # export formats
factframe mcp                  # start the MCP server (same as factframe-mcp)
```

`render` options: `--out <dir>`, `--format <name>` and `--typography <name>` to adapt the same spec, `--png` / `--pdf` / `--html` / `--svg` / `--pptx` to pick outputs, `--force` to export despite errors.

### Editable exports

`--svg` writes one SVG per slide and `--pptx` one PowerPoint deck. Both are drawn from the page as the browser laid it out, so they match the PNG; the text stays text and every bar, dot, line and donut segment is a separate shape you can recolor or move.

```bash
factframe render spec.json --pptx --svg
```

- **SVG** opens in Figma, Illustrator, Inkscape or a browser. Fonts are embedded for browsers; design tools use their own copy of the font.
- **PowerPoint** also opens in Keynote and Google Slides. Lines break where they broke in the PNG (soft line breaks): delete them to let PowerPoint rewrap a paragraph. PowerPoint uses the fonts installed on the computer: install the typography's fonts (all free on Google Fonts) for an exact match; `factframe typography` lists them.
- Figures in these files are no longer checked: edit the spec and render again rather than changing a number by hand.

## The spec in brief

```json
{
  "title": "Hybrid Work Survey 2026",
  "format": "linkedin-portrait",
  "typography": "editorial",
  "sources": {
    "modes": { "title": "Hybrid Work Survey 2026 — work modes", "file": "data/modes.csv" }
  },
  "facts": {
    "hybrid":  { "source": "modes", "cell": "B2", "unit": "%", "label": "work in a hybrid mode" },
    "on_site": { "source": "modes", "cell": "B3", "unit": "%" },
    "gap":     { "formula": "hybrid - on_site", "unit": "points" }
  },
  "slides": [
    { "blocks": [
      { "type": "title", "kicker": "The finding", "title": "More than half of employees now work hybrid" },
      { "type": "pictogram", "fact": "hybrid" },
      { "type": "donut", "series": { "source": "modes", "labels": "A2:A4", "values": "B2:B4", "unit": "%" } }
    ]}
  ]
}
```

- A figure comes from a **file** (`cell`: the value is read from the CSV or XLSX, local or online, a Google Sheet, or an Excel named range), from a **publication** (`value` + `locator`: page, table) or from a **calculation** (`formula`: the value is computed and the formula traced).
- In texts, a figure is written `{{id}}`. A number typed by hand triggers a warning.
- Each slide's footer automatically cites the sources of the figures it shows.

The full format reference, the design rules and the linter fix table are in [the Claude skill](skills/factframe/reference.md).

## Blocks

`title` · `text` · `callout` · `big-number` · `stat-grid` · `pictogram` · `bar-chart` · `line-chart` · `donut` · `comparison` · `steps` · `timeline` · `quote` · `sources`

## Icons

About 2,200 icons from [Lucide](https://lucide.dev) (ISC license, bundled in `src/vendor/lucide`) illustrate labels: `"icon": "users"` on a big number, grid and step items, callouts, comparisons and list items. `factframe icons team growth` finds names; older Lucide names still work. Icons stay vector shapes in the SVG and PowerPoint exports.

## Data sources

| Source | In the spec | Location in the notes |
|---|---|---|
| CSV or XLSX file | `"file": "data/survey.xlsx"`, `"cell": "Results!B2"` | `survey.xlsx › Results!B2` |
| Excel named range | `"cell": "TotalRevenue"`, or `"values": "Revenue"` in a series | `book.xlsx › Data!B9 (TotalRevenue)` |
| Online CSV or XLSX | `"file": "https://…/data.csv"` | `data.csv › B2`, with the download time |
| Google Sheet | `"file": "https://docs.google.com/spreadsheets/d/…/edit#gid=0"` (shared by link) | `Google Sheet › B2`, with the download time |
| Table in the spec | `"data": [["mode", "share"], ["Hybrid", 54]]` plus `url` or `document` | `<id> (embedded data) › B2` |
| Publication or web page | `"value": 41.5`, `"locator": "p. 3, table 1"` | `p. 3, table 1` |
| Calculation | `"formula": "a - b"` | `computed: a - b = 61 - 43` |

## Typography

factframe bundles 16 open-source font families (SIL Open Font License, via [Fontsource](https://fontsource.org)) and 11 presets that pair them for a kind of infographic. Fonts are embedded in the rendered page, so exports look the same on every machine, offline.

![The 11 typography presets](docs/typography-presets.png)

| Preset | Heading / body | For |
|---|---|---|
| `modern` (default) | Inter / Inter | any topic |
| `corporate` | Manrope / Inter | consulting, finance, B2B |
| `editorial` | Fraunces / Source Sans 3 | magazines, newsletters, studies |
| `newsroom` | Playfair Display / Archivo | data journalism, press |
| `tech` | Space Grotesk / Inter + JetBrains Mono | SaaS, AI, developers |
| `startup` | Bricolage Grotesque / DM Sans | LinkedIn, marketing |
| `playful` | Fredoka / Nunito | education, general public |
| `luxury` | DM Serif Display / Manrope | premium brands, real estate |
| `impact` | Oswald / Archivo | sports, events, shock figures |
| `institutional` | Source Serif 4 / Source Sans 3 | public sector, health, annual reports |
| `minimal` | Instrument Serif / Inter | design, culture, sustainability |

Set `"typography": "<preset>"` in the spec or the brand kit, or adjust a preset with an object: `{ "preset": "editorial", "numbers": "Inter" }`. `node scripts/typography-specimens.js` renders the specimens above.

## What the linter checks

| Check | Level |
|---|---|
| Figure without a source, unknown source, empty or non-numeric cell | error |
| Typed value different from the cell or the calculation | error |
| Donut parts not adding up to 100%, mixed units in a chart | error |
| Text overflowing the slide, insufficient contrast (WCAG) | error |
| Unknown typography preset or font | error |
| Figure hard-coded in a text, figure without a location in its source | warning |
| Rounding that does not add up, text too small for mobile, slide too dense | warning |
| Chart labels drawn over each other, value axis not starting at zero | warning |
| Example data from a template still in the spec | warning |

## Formats

| Name | Size | Use |
|---|---|---|
| `linkedin-portrait` | 1080×1350 | LinkedIn carousel, Instagram portrait |
| `square` | 1080×1080 | square post |
| `story` | 1080×1920 | story, reel |
| `slide-16x9` | 1920×1080 | presentation |
| `a4-portrait` | A4 | print (PNG ≈ 290 dpi, vector PDF) |

## Using it with Claude: the MCP server

The local MCP server (stdio) exposes five tools:

| Tool | Role |
|---|---|
| `get_guide` | Spec format, design rules, block catalogue, typography presets, formats. Claude reads it before its first spec. |
| `search_icons` | Finds icon names for an idea ("money growth", "team"). |
| `get_template` | A complete starting spec (carousel, post, report) with its example data embedded, ready to adapt. |
| `check_infographic` | Checks a spec without writing anything. On request, returns an image of each slide. |
| `render_infographic` | Checks, then exports (PNG, PDF, HTML, source notes; on request editable SVG and PowerPoint). Returns the file paths and a preview of each slide, so Claude looks at its work before delivering it. |

The spec is passed either by path (`spec_path`) or directly as JSON (`spec`). In the latter case a source can carry its table (`"data": [["mode", "share"], ["Hybrid", 54]]`), so a client without file access, such as Claude Desktop, can send everything at once. Both check and render accept `format` and `typography` to try variants. The browser stays open between calls: after the first one, a check takes under a second.

Install the dependencies first (`npm install` in the repository folder), then:

**Claude Code**

```bash
claude mcp add factframe -- node /path/to/factframe/bin/factframe-mcp.js
```

Or install the repository as a Claude Code plugin: `.claude-plugin/plugin.json` declares both the `factframe` skill and the MCP server.

**Claude Desktop** (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "factframe": {
      "command": "node",
      "args": ["C:\\path\\to\\factframe\\bin\\factframe-mcp.js"],
      "env": { "FACTFRAME_OUT_DIR": "C:\\Users\\me\\Documents\\factframe" }
    }
  }
}
```

A spec passed as JSON is exported to `FACTFRAME_OUT_DIR/<title>/` (default `~/factframe/<title>/`); a spec passed by path, to `out/` next to it. `out_dir` lets you choose.

The server acts with the user's rights: it reads the files the spec cites, downloads the online tables it cites, and writes to the output folder. It is meant to run locally, not to be exposed on a network.

Without MCP, the `skills/factframe` skill does the same job through the CLI.

## Brand kit

`"brand": "my-brand.json"` replaces all or part of [brands/default.json](brands/default.json): colors (light, dark, chart series), typography (a preset, or the brand's own font files under `fontFiles`) and a footer logo. The linter checks contrast again.

## Roadmap

- [x] Local MCP server (stdio)
- [x] Bundled fonts and typography presets
- [x] Line charts
- [x] `init` command and templates (carousel, post, report)
- [ ] Hosted MCP server (HTTP, authentication, files served for download) to use it from Claude or ChatGPT without installing anything
- [x] Icon library (Lucide)
- [ ] Maps, before/after and top-10 blocks
- [x] Editable export: SVG and PowerPoint
- [ ] Figma plugin
- [x] Excel named ranges, online tables and Google Sheets sources
- [ ] Bridge to HyperFrames to animate an infographic

## Development

```bash
npm test                                 # unit tests + browser rendering tests
node scripts/typography-specimens.js     # re-render docs/typography/
```

`FACTFRAME_SKIP_BROWSER=1` skips the tests that launch Chromium; `FACTFRAME_CHROME=<path>` forces an executable.

## License of bundled fonts

The fonts come from npm packages published by Fontsource and are distributed under the SIL Open Font License 1.1. Each package in `node_modules/@fontsource*` carries its license file.
