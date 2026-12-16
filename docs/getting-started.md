# Getting started: your first sourced infographic

This guide takes you from nothing to a LinkedIn carousel built from your own data, in about fifteen minutes. You will create a project from a template, edit it in the studio, replace the example data with yours, fix what the linter flags, and export.

If you use Claude Code, you can also skip to [With an agent](#with-an-agent): the agent does the same steps for you.

## 1. Check your computer

You need Node.js 20.11 or later and a Chromium browser (Chrome or Edge already installed is enough).

```bash
npx factframe doctor
```

```
  ✔ Node.js      24.11.0
  ✔ Browser      Google Chrome 143.0.7499.40
  ✔ Fonts        16 families bundled
  ✔ Icons        2,197 icons
  ✔ Test render  rendered and checked in 0.4 s
```

If the browser line fails, run `npx playwright install chromium` or install Google Chrome.

## 2. Create a project

```bash
npx factframe init
```

factframe asks a few questions: a template (`carousel`, `post` or `report`), a folder, a title, a format, a typography, and whether to open the studio. Press enter to keep the suggestions. You get:

| File | What it is |
|---|---|
| `infographic.json` | The spec: sources, figures and slides |
| `data/*.csv` | Example data. Replace it with yours |
| `factframe.schema.json` | Lets your editor autocomplete and check the spec |

Prefer flags? `npx factframe init my-carousel --template carousel --typography startup`.

## 3. Open the studio

```bash
npx factframe studio my-carousel/infographic.json --open
```

![The studio: slides on the left, the slides in the middle, the selected block's settings on the right](studio.png)

The studio is where you edit, without touching JSON if you prefer:

- **Double-click a text** on a slide to change it in place; Enter saves, Escape cancels. Figures show as `{{id}}` while you type, so they stay tied to their source.
- **Click a block** to edit all its settings on the right: figure, icon, size, chart options. Move, duplicate or delete it from the same panel, or add a new block.
- **The slide list** on the left adds, reorders, duplicates and deletes slides.
- **Figures**: every figure with its value and where it comes from. Click a cell in a table to create a figure from it, or to point an existing figure at it.
- **Design**: format, typography, tone, footer.
- **Checks**: what the linter found; click a finding to jump to the block. The pill at the top counts them.
- **Undo and redo** (Ctrl+Z, Ctrl+Y) cover every change.

Every change is saved to `infographic.json` at once, and the slides refresh. You can also edit the file in your editor at the same time: the studio follows every save.

Keep it open while you work through the next steps.

## 4. Understand the spec

The studio edits the spec for you, but it helps to know what is in it. Open `infographic.json` in your editor. In VS Code, the `"$schema"` line at the top gives you autocompletion (block types, properties, formats, icons) and underlines mistakes as you type.

A spec has three parts.

**Sources** say where the data comes from:

```json
"sources": {
  "results": { "title": "Acme Hybrid Work Survey 2026", "short": "Acme survey 2026", "file": "data/results.csv" }
}
```

**Facts** are the figures, each tied to a source:

```json
"facts": {
  "main_share": { "source": "results", "cell": "B2", "unit": "%", "label": "of employees work hybrid" },
  "gap": { "formula": "group_a - group_b", "unit": "points" }
}
```

`cell` uses Excel notation: `B2` is the second column, second row. factframe reads the value from the file, so you never type it.

**Slides** are made of blocks:

```json
{ "blocks": [
  { "type": "title", "kicker": "The finding", "title": "More than half of employees now work hybrid" },
  { "type": "big-number", "fact": "main_share", "icon": "users" }
] }
```

In a text, write a figure as `{{main_share}}`, and emphasize a word with `**word**`.

## 5. Put in your data

Replace `data/results.csv` with your own table, or point the source at another file:

| Your data is… | Write |
|---|---|
| a CSV or Excel file | `"file": "data/survey.xlsx"`, then `"cell": "Results!B2"` |
| a named cell or range in Excel | `"cell": "TotalRevenue"`, or `"values": "Revenue"` in a chart series |
| a Google Sheet (shared by link) | `"file": "https://docs.google.com/spreadsheets/d/…/edit#gid=0"` |
| a figure from a report or web page | `"value": 41.5, "locator": "p. 12, table 3"`, and the source gets a `"url"` or `"document"` |
| a calculation | `"formula": "(sales_2026 - sales_2025) / sales_2025 * 100"` |

Charts read whole ranges: `"series": { "source": "results", "labels": "A2:A6", "values": "B2:B6", "unit": "%" }`.

Then update the source's `title` so readers know where the figures come from. Until you do, the linter reminds you that the template's example data is still there.

## 6. Write the message

Each slide makes one point, and its title says it. Write "Hybrid work has overtaken the office", not "Work modes". Keep the `kicker` for the section name, and the chart title for what is measured, among whom and in which unit.

Run `npx factframe blocks` for every block and its properties. The [reference](../skills/factframe/reference.md) explains which block fits which kind of figure.

## 7. Fix what the linter flags

The linter runs in the studio (the Checks tab), and on demand:

```bash
npx factframe lint my-carousel/infographic.json
```

```
✖ error   [unknown-fact] slide 2 · block 2 (big-number) — Fact "main_shar" is not declared in "facts".
          → Did you mean "main_share"? Otherwise declare it in "facts" with its source.
⚠ warning [hard-number] slide 3 · block 1 (title) — Number typed by hand, with no source: "54%".
          → Declare it in "facts" with its source and write {{id}} in the text.
```

Errors block the export; warnings point to real problems too. The ones you will meet most:

| Finding | What to do |
|---|---|
| `hard-number` | A number typed in a text: declare it as a fact and write `{{id}}` |
| `overflow` | Too much on the slide: shorten the texts or split the slide |
| `parts-sum` | Donut parts do not add up to 100%: a category is missing |
| `contrast` | Text hard to read on its background: fix the brand colors |
| `template-data` | The template's example data is still in a source |

A typo in the JSON itself (a comma before `}`, a comment, single quotes) is reported with its line and column.

## 8. Make it yours

- **Format**: `"format": "square"` (or `story`, `slide-16x9`, `a4-portrait`). Try them in the studio's Design tab first.
- **Typography**: `"typography": "editorial"`. Run `npx factframe typography` to see the 11 presets.
- **Icons**: `"icon": "users"` on big numbers, grid and step items, callouts, comparisons and list items. Find names with `npx factframe icons money growth`.
- **Brand**: `npx factframe brand my-carousel/brand.json --accent "#1B64BE" --name "Acme" --logo logo.png` builds a brand kit from your color and checks that every text stays readable on it. Then add `"brand": "brand.json"` to the spec. See the [brand kit section](../skills/factframe/reference.md#brand-kit) of the reference to fine-tune it.
- **Reuse it**: when the carousel is right, `npx factframe template save my-carousel/infographic.json monthly-kpis` turns it into a template for next month (`--global` keeps it for you only; without it, commit `.factframe/templates` to share it with your team). Start from it with `npx factframe init may --template monthly-kpis`.

## 9. Export

```bash
npx factframe render my-carousel/infographic.json
```

In `my-carousel/out/` you get one PNG per slide, a PDF, the HTML and the **source notes**: every figure shown, with its exact value and the cell or page it came from.

- **LinkedIn carousel**: post the PDF as a document.
- **Editable files**: add `--pptx` for PowerPoint, Keynote or Google Slides, or `--svg` for Figma and Illustrator. The text stays editable. Change figures in the spec and render again, not in these files.

## With an agent

Install the Claude Code plugin once:

```bash
claude plugin marketplace add orio2n/factframe
claude plugin install factframe@factframe
```

Then ask, for example:

> Make a 6-slide LinkedIn carousel from `survey.xlsx`: the main finding, the breakdown by department and the trend since 2020. Use the corporate typography.

The agent writes the spec, checks it, looks at every slide and gives you the files with their source notes. The plugin also adds commands for common tasks: `/factframe:carousel survey.xlsx`, `/factframe:ideas survey.xlsx` (three storylines before writing anything), `/factframe:check`, `/factframe:adapt infographic.json square story`, `/factframe:brand #1B64BE Acme`, `/factframe:template save`. The [README](../README.md#four-ways-to-use-it) lists them all, and covers other agents and MCP clients.
