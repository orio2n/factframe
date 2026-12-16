<p align="center">
  <img src="docs/logo.png" alt="factframe" width="300">
</p>

<p align="center"><b>Open-source infographics for AI agents, where every figure can be checked.</b></p>

<p align="center">
  <a href="LICENSE"><img alt="License: Apache 2.0" src="https://img.shields.io/badge/license-Apache%202.0-1b64be"></a>
  <a href="https://github.com/orio2n/factframe/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/orio2n/factframe/actions/workflows/ci.yml/badge.svg"></a>
  <img alt="Node.js 20.11+" src="https://img.shields.io/badge/node-%E2%89%A520.11-16181d">
  <img alt="Made for agents" src="https://img.shields.io/badge/made%20for-Claude%20Code%20%C2%B7%20MCP-f2a600">
</p>

<p align="center">
  <a href="#quick-start">Quick start</a> ·
  <a href="#four-ways-to-use-it">Ways to use it</a> ·
  <a href="#what-you-can-make">What you can make</a> ·
  <a href="skills/factframe/reference.md">Spec reference</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

![Slides made with factframe](docs/showcase.png)

factframe turns a JSON spec (sources, figures, slides) into infographics ready to publish: a LinkedIn carousel, a square post, a story, a 16:9 slide or an A4 page. Every figure shown is **read from its source**: an Excel or CSV cell, a Google Sheet, or the exact page of a publication. Before anything is exported, a linter checks the figures, the sources, text overflow and contrast. Every export comes with **source notes** that tie each figure to the cell or page it came from.

It is the still-image counterpart of [HyperFrames](https://github.com/heygen-com/hyperframes): an agent writes the content; factframe guarantees that the numbers are right, the layout holds and the file has the right format.

## Why

Models that "draw" an infographic often make up the numbers, and an agent writing raw HTML has no way to prove its figures match the data. factframe splits the job:

- **the agent** chooses the message, the structure and the blocks;
- **factframe** reads the values at the source, formats them, lays them out, checks everything in a real browser and exports. A figure without a source blocks the export.

## Quick start

```bash
npx factframe init                                   # guided: template, format, typography (or: init my-carousel --template carousel)
npx factframe studio my-carousel/infographic.json    # edit in the browser: texts, blocks, slides, figures, design
npx factframe render my-carousel/infographic.json    # PNG per slide, PDF, HTML and source notes in my-carousel/out/
```

New to factframe? The **[getting-started guide](docs/getting-started.md)** walks you from an empty folder to a carousel built from your own data in about fifteen minutes.

Requirements: Node.js 20.11+ and a Chromium browser (Chrome or Edge already installed works; otherwise `npx playwright install chromium`). `npx factframe doctor` checks both.

In VS Code and other editors, the `"$schema"` line that `init` writes gives autocompletion and checks for every block, property, format and icon while you type. Mistakes come with suggestions (`Unknown block type "big_number". Did you mean "big-number"?`), and JSON syntax errors with their line, column and likely cause.

From a clone of this repository: `npm install`, then `node bin/factframe.js …` instead of `npx factframe …`.

## Four ways to use it

**1. Claude Code plugin** (skill and MCP server together)

```bash
claude plugin marketplace add orio2n/factframe
claude plugin install factframe@factframe
```

In Claude Code itself: `/plugin marketplace add orio2n/factframe`, then `/plugin install factframe@factframe`. Then ask: *"Make a LinkedIn carousel from survey.xlsx"*, or run one of the plugin's commands:

| Command | What it does |
|---|---|
| `/factframe:new [template] [folder]` | Start from a template (built-in, yours or your team's), put in your data, open the studio |
| `/factframe:carousel <data or link>` | A LinkedIn carousel end to end: data, story, checks, PDF |
| `/factframe:post <figure or data>` | One square post around a key figure, with a caption |
| `/factframe:report <data or publication>` | A printable A4 summary |
| `/factframe:ideas <data>` | Three storylines from a table, with the figures each one would use |
| `/factframe:check [spec]` | Lint, fix every finding without touching a figure, look at each slide |
| `/factframe:adapt <spec> <formats>` | The same infographic as a square post, a story, a 16:9 slide or an A4 page |
| `/factframe:export [spec] [outputs]` | PNG, PDF, HTML, SVG or PowerPoint, with the source notes |
| `/factframe:brand <#hex> [name]` | A brand kit from one color, checked for contrast and applied |
| `/factframe:template list\|save\|use\|remove` | Save a finished infographic as a personal or team template, and start from it |
| `/factframe:studio [spec]` | Open the visual editor |
| `/factframe:sources [spec]` | Audit how every figure is traced, and list the weak links |

**2. Agent skill** for Claude Code, Codex, Cursor and other agents that read skills

```bash
npx skills add orio2n/factframe
```

The skill teaches the agent the spec format, the design rules and how to fix each linter finding; the agent runs the CLI. The `factframe` skill is the one to install; the repository's other skills are the plugin's commands above.

**3. MCP server** for Claude Desktop and any MCP client

```json
{
  "mcpServers": {
    "factframe": {
      "command": "npx",
      "args": ["-y", "factframe@latest", "mcp"],
      "env": { "FACTFRAME_OUT_DIR": "C:\\Users\\me\\Documents\\factframe" }
    }
  }
}
```

Five tools: `get_guide`, `get_template`, `search_icons`, `check_infographic` and `render_infographic`. The check and render tools return an image of every slide, so the agent looks at its work before delivering it. A spec can carry its tables (`"data": [["mode", "share"], ["Hybrid", 54]]`), so clients without file access can send everything in one call. Exports land in `FACTFRAME_OUT_DIR/<title>/` (default `~/factframe/<title>/`), or next to the spec when it is given by path.

**4. Studio and command line**

![The factframe studio](docs/studio.png)

`factframe studio <spec.json> --open` opens the visual editor in your browser. Double-click a text on a slide to rewrite it; click a block to edit its settings; add, move and delete slides and blocks; click a cell of a data table to create a figure from it; change format and typography. Every change is saved to the spec file at once, with undo and redo, and the linter's findings stay in view. The file remains the reference: edit it in your code editor at the same time if you like.

```bash
factframe init [<folder>]        # start from a template; without a folder, asks a few questions
factframe doctor                 # check Node.js, the browser, fonts and a test render
factframe studio <spec.json>     # visual editor and live preview (--open to open it; alias: preview)
factframe render <spec.json>     # check, then export (--png --pdf --html --svg --pptx)
factframe lint <spec.json>       # check only (--json for agents, --static without a browser)
factframe blocks | formats | typography | templates
factframe icons <words>          # find icon names ("money growth", "team")
factframe template save <spec> <name>   # save a spec as a team template (--global: personal)
factframe brand <file> --accent <#hex>  # a brand kit from one color, with a contrast report
factframe schema                 # JSON Schema of a spec, for editors
factframe mcp                    # start the MCP server
```

`--format` and `--typography` adapt the same spec without editing it; `--force` exports despite errors (not recommended).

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
      { "type": "big-number", "fact": "hybrid", "icon": "users" },
      { "type": "callout", "text": "Hybrid is {{gap}} ahead of fully on-site work." }
    ]}
  ]
}
```

- A figure comes from a **table** (`cell`), from a **publication** (`value` plus `locator`: page, table) or from a **calculation** (`formula`, traced in the notes).
- In texts, a figure is written `{{id}}`; a number typed by hand triggers a warning.
- Each slide's footer cites the sources of the figures it shows.

The full reference (blocks, typography, icons, design rules, linter fixes) is in [skills/factframe/reference.md](skills/factframe/reference.md).

## What you can make

| | |
|---|---|
| **Formats** | LinkedIn carousel / Instagram portrait (1080×1350), square post, story (1080×1920), 16:9 slide, printable A4 |
| **Blocks** | `title` · `text` · `callout` · `big-number` · `stat-grid` · `pictogram` · `bar-chart` · `line-chart` · `donut` · `table` · `ranking` · `comparison` · `steps` · `timeline` · `quote` · `sources` |
| **Typography** | 16 open-source font families in 11 presets: modern, corporate, editorial, newsroom, tech, startup, playful, luxury, impact, institutional, minimal |
| **Icons** | About 2,200 [Lucide](https://lucide.dev) icons, found by theme with `factframe icons` |
| **Templates** | `carousel` (LinkedIn, 6 slides), `post` (one key figure), `report` (A4, 2 pages), plus your own and your team's |
| **Brand kits** | Colors (light, dark, chart series), typography or your own font files, footer logo; generated from one color with `factframe brand` |
| **Exports** | PNG, PDF, HTML, **editable SVG and PowerPoint** (text stays text, shapes stay shapes), source notes in Markdown and JSON |

![The 11 typography presets](docs/typography-presets.png)

## Your brand and your team's templates

```bash
npx factframe brand brand.json --accent "#1B64BE" --name "Acme" --typography corporate --logo logo.png
```

`factframe brand` derives the whole palette from one color (light and dark slides, chart series, text on accent covers) and checks every pair the slides use against WCAG contrast. When a color is too light for figures, it says which darker shade passes. Then point a spec to it with `"brand": "brand.json"`.

```bash
npx factframe template save monthly/infographic.json monthly-kpis --description "Monthly KPI carousel"
npx factframe init april --template monthly-kpis
```

`template save` turns a finished infographic into a template, with its data files, brand kit, logo and fonts. Its sources are marked as example data, so the linter reminds whoever starts from it to put in fresh figures (`--keep-sources` for a recurring report that always reads the same files). Templates are found in three places, the first one winning:

| Kind | Where | Shared with |
|---|---|---|
| Project | `.factframe/templates/` in the current folder | your team, once committed |
| Personal (`--global`) | `~/.factframe/templates/` (or `$FACTFRAME_HOME/templates`) | you, in every project |
| Built-in | shipped with factframe | everyone |

`factframe templates` lists them all and `factframe template remove <name>` deletes one.

## Data sources

| Source | In the spec | Location in the source notes |
|---|---|---|
| CSV or XLSX file | `"file": "data/survey.xlsx"`, `"cell": "Results!B2"` | `survey.xlsx › Results!B2` |
| Excel named range | `"cell": "TotalRevenue"`, or `"values": "Revenue"` in a series | `book.xlsx › Data!B9 (TotalRevenue)` |
| Online CSV or XLSX | `"file": "https://…/data.csv"` | `data.csv › B2`, with the download time |
| Google Sheet | `"file": "https://docs.google.com/spreadsheets/d/…/edit#gid=0"` (shared by link) | `Google Sheet › B2`, with the download time |
| Table in the spec | `"data": [["mode", "share"], ["Hybrid", 54]]` plus `url` or `document` | `<id> (embedded data) › B2` |
| Publication or web page | `"value": 41.5`, `"locator": "p. 3, table 1"` | `p. 3, table 1` |
| Calculation | `"formula": "a - b"` | `computed: a - b = 61 - 43` |

## What the linter checks

| Check | Level |
|---|---|
| Figure without a source, unknown source, empty or non-numeric cell | error |
| Typed value different from the cell or the calculation | error |
| Donut parts not adding up to 100%, mixed units in a chart | error |
| Text overflowing the slide, insufficient contrast (WCAG) | error |
| Unknown block, property, icon, typography or font | error |
| Figure hard-coded in a text, figure without a location in its source | warning |
| Rounding that does not add up, text too small for a phone, slide too dense | warning |
| Chart labels drawn over each other, value axis not starting at zero | warning |
| Example data from a template still in the spec | warning |

## How it works

```
spec.json ──► compile ──► one HTML page ──► Chromium ──► checks ──► exports
 sources       read every figure at          (Playwright)   overflow    PNG · PDF · HTML
 facts         its source, render blocks,                   contrast    SVG · PowerPoint
 slides        static checks                                density     source notes
```

The SVG and PowerPoint exports are drawn from the page as the browser laid it out, so they match the PNG: the text stays text (with the same line breaks) and every bar, dot, line, icon and donut segment is a separate shape. PowerPoint uses the fonts installed on the computer; install the typography's fonts (all free on Google Fonts) for an exact match. Figures in these files are no longer checked: change the spec and render again.

## Roadmap

- [x] Spec, blocks, linter, PNG and PDF exports, source notes
- [x] MCP server, Claude skill and Claude Code plugin
- [x] Bundled fonts, typography presets and Lucide icons
- [x] Line charts, templates and `init`
- [x] Editable SVG and PowerPoint exports
- [x] Excel named ranges, online tables and Google Sheets
- [x] Live preview and visual editor (studio)
- [x] Plugin commands, team templates and brand kits from one color
- [ ] Hosted MCP server, to use factframe from claude.ai or ChatGPT without installing anything
- [x] Table and ranking blocks
- [ ] Map block
- [ ] Figma plugin
- [ ] Bridge to HyperFrames to animate an infographic

## Contributing

Contributions are welcome: blocks, typography presets, templates, checks, docs. Read [CONTRIBUTING.md](CONTRIBUTING.md) to get started, and [AGENTS.md](AGENTS.md) if you work with a coding agent. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report security problems as described in [SECURITY.md](SECURITY.md).

```bash
npm test                          # unit, rendering, export and MCP tests
node scripts/showcase.js          # docs/showcase.png and docs/logo.png
node scripts/typography-specimens.js
```

## License

factframe is released under the [Apache License 2.0](LICENSE). Bundled fonts are under the SIL Open Font License 1.1 and the Lucide icons under the ISC license; see [CREDITS.md](CREDITS.md).
