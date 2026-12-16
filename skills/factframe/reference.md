# factframe reference

Spec format, block choice, typography, design rules and linter fixes.

## Spec format

```json
{
  "title": "Hybrid Work Survey 2026",
  "format": "linkedin-portrait",
  "locale": "en-US",
  "brand": "default",
  "typography": "editorial",
  "footer": { "left": "First Last · Firm" },
  "sources": {
    "survey": { "title": "Hybrid Work Survey 2026, table 2", "short": "Survey 2026", "file": "data/survey.xlsx" },
    "study":  { "title": "Exact title of the publication", "publisher": "Publisher", "date": "2025-11", "url": "https://…", "accessed": "2026-12-15" }
  },
  "facts": {
    "hybrid":    { "source": "survey", "cell": "Results!B2", "unit": "%", "scale": 100, "label": "of employees work hybrid" },
    "benchmark": { "source": "study", "value": 41.5, "unit": "%", "decimals": 1, "locator": "p. 3, table 1" },
    "gap":       { "formula": "hybrid - benchmark", "unit": "points" }
  },
  "slides": [
    { "tone": "accent", "valign": "between", "blocks": [ { "type": "title", "size": "xl", "title": "…" } ] },
    { "blocks": [ { "type": "title", "size": "m", "kicker": "The finding", "title": "…" }, { "type": "big-number", "fact": "hybrid" } ] }
  ]
}
```

**Sources.** Each source has a readable `title` and a way to check it: `file` (CSV or XLSX, path relative to the spec), `url`, or `document` (an offline source). `short` is the short name shown in the slide footer.

`file` can also be an online table: a CSV or XLSX link, or a Google Sheets link (`https://docs.google.com/spreadsheets/d/…/edit#gid=…`: the tab in the link is read as CSV; the sheet must be shared as "Anyone with the link can view"). The data is downloaded at each check and the source notes record when.

A source can also carry its table in `data`: a list of rows (`[["mode", "share"], ["Hybrid", 54]]`, first row = header) or CSV text. Figures are read from it with `cell`, as from a file. Then add `url` or `document` to say where the data comes from, and only copy values read in that source.

**Figures (`facts`).**
- File source: `cell` in Excel notation (`B3`, `Sheet1!B3`, `'My sheet'!B3`), or a name defined in the workbook (`"cell": "TotalRevenue"`). The value is **read from the cell**: do not write `value`. If Excel stores a percentage as 0.54, add `"scale": 100`.
- URL or document source: `value` (a number) and `locator` (page, table, chart or paragraph).
- Computed figure: `formula` with fact ids, numbers, `+ - * /` and parentheses. Example of a change: `"(sales_2026 - sales_2025) / sales_2025 * 100"` with `"unit": "%"` and `"sign": true`.
- Display: `unit` (`%`, `€`, `$`, `M€`, `points`, `days`…), `decimals`, `prefix` (e.g. `$`), `sign` (shows +/−), `label` (default label).
- `locale` sets number formatting: `en-US` (default) writes `1,200` and `54%`; `fr-FR` writes `1 200` and `54 %`.

**In texts**, a figure is written `{{id}}` and `**word**` emphasizes. Never type a statistic by hand: the linter flags it (`hard-number`). Years and small counts ("3 levers") are fine.

**Series.** `bar-chart`, `line-chart`, `donut` and `ranking` can read a whole range: `"series": { "source": "survey", "labels": "A2:A6", "values": "B2:B6", "unit": "%" }`.

**Several lines.** `line-chart` takes 2 to 4 named lines covering the same periods:

```json
{ "type": "line-chart", "title": "Respondents by work mode, %", "highlight": "Hybrid",
  "lines": [
    { "name": "Hybrid",  "series": { "source": "trend", "labels": "A2:A9", "values": "B2:B9", "unit": "%" } },
    { "name": "On site", "series": { "source": "trend", "labels": "A2:A9", "values": "C2:C9", "unit": "%" } }
  ] }
```

Each line is named and valued at its end (no legend). `show` picks the values printed: `ends` (first and last, the default for one line), `last` (the default for several), `all` (up to 12 points) or `none`. When the periods are numbers (years), they are spaced in proportion, so a gap in the years shows.

**Tables.** `table` shows row labels and 1 to 5 columns; every cell is read from the source, so each value is traced like a fact:

```json
{ "type": "table", "title": "Share who agree, %", "source": "survey", "labels": "A2:A5", "header": "Statement",
  "columns": [
    { "label": "Employees", "values": "B2:B5", "unit": "%" },
    { "label": "Managers",  "values": "C2:C5", "unit": "%" }
  ],
  "bars": "Managers", "sort": "desc", "highlight": "Team cohesion has worsened" }
```

A column reads a range (`values`), or lists one fact per row (`facts: ["a", "b", null]`, null for a cell without data). Each column has its own `unit`, `decimals`, `scale`, `sign`. `bars` draws one column as bars from zero. `sort` orders the rows by `sortBy` (a column label; default: the bars column, else the first). Keep 12 rows and 4 columns at most on a portrait slide (6 columns on a wide one).

**Rankings.** `ranking` orders items by value, shows their rank and a bar, and with `previous` the places gained or lost since an earlier period:

```json
{ "type": "ranking", "title": "Most valued benefits, % of employees",
  "series": { "source": "benefits", "labels": "A2:A7", "values": "B2:B7", "unit": "%" },
  "previous": { "values": "C2:C7" }, "top": 5 }
```

`previous` reads like `series` (same source, labels and unit unless given). Equal values share a rank (1, 2, 2, 4). `order: "asc"` when the lowest value ranks first (a time, a price). `top` keeps the first N; the others still count for the ranks. `bars: false` removes the bars; `newLabel` replaces "new" for an item absent from the previous period (`"nouveau"` in French). Say what the arrows mean in `note`. The values of the previous period are listed in the source notes as values used in calculations.

**Slides.** `tone`: `default`, `accent` (cover) or `dark` (closing). `valign`: `auto` by default (title at the top, the rest centered), `top`, `center`, `bottom`, `between`. The footer (the slide's sources, author, page number) is automatic.

## Choosing the right block

Run `factframe blocks` for the exact properties.

| What you show | Block |
|---|---|
| One strong figure | `big-number` (one per slide) |
| A share of a population ("54 out of 100") | `pictogram` |
| The parts of a whole (2 to 6, adding up to 100%) | `donut` |
| Quantities compared across categories | `bar-chart` (`sort: "desc"`, except for ordered categories) |
| A change over time (4 periods or more), 1 to 4 measures | `line-chart` |
| A change over 2 or 3 periods | `bar-chart` with periods in order (`sort: "none"`), or `comparison` |
| Two groups, or before/after | `comparison` |
| 2 to 6 key figures of equal weight | `stat-grid` |
| Several figures per item that the reader looks up (by region, by group, by year) | `table` (`bars` on the column that carries the message) |
| An order, and who moved up or down | `ranking` (`previous` for the places gained or lost) |
| A process | `steps` |
| A chronology | `timeline` |
| A testimony | `quote` (with `source`) |
| The sentence to remember | `callout` |
| The detailed list of sources | `sources` (last slide) |

## Icons

About 2,200 Lucide icons (ISC license) can illustrate a label: `"icon": "<name>"` on `big-number`, on `stat-grid` and `steps` items, on `callout`, on each side of `comparison`, and on `text` items written `{ "icon": "…", "text": "…" }`. Find names with `factframe icons <words>` (or the `search_icons` MCP tool); older Lucide names still work. An unknown name is an error that lists close names.

- An icon illustrates the idea of a label; it never replaces a figure, a unit or a source.
- Use the same icon style throughout: all items of a grid or a list with icons, or none.
- Prefer literal icons (`users`, `house`, `calendar`) over abstract ones.

## Typography

`"typography"` picks a preset: a pair of fonts plus weights, spacing and case tuned to work together. Run `factframe typography` for the full list.

| Preset | Fonts (heading / body) | Use it for |
|---|---|---|
| `modern` (default) | Inter / Inter | Any topic; neutral and very legible |
| `corporate` | Manrope / Inter | Consulting, finance, B2B |
| `editorial` | Fraunces / Source Sans 3 | Magazines, newsletters, studies |
| `newsroom` | Playfair Display / Archivo | Data journalism, press |
| `tech` | Space Grotesk / Inter, JetBrains Mono kicker | SaaS, AI, developers |
| `startup` | Bricolage Grotesque / DM Sans | LinkedIn, marketing, social media |
| `playful` | Fredoka / Nunito | Education, general public |
| `luxury` | DM Serif Display / Manrope | Premium brands, real estate |
| `impact` | Oswald (capitals) / Archivo | Sports, events, shock figures |
| `institutional` | Source Serif 4 / Source Sans 3 | Public sector, health, annual reports |
| `minimal` | Instrument Serif / Inter | Design, culture, sustainability |

To adjust a preset, give an object instead of a name. Roles: `heading`, `body`, `numbers` (big figures), `kicker`, `quote`. Tuning: `headingWeight`, `headingTracking`, `headingLeading`, `headingTransform`, `headingScale`, `subheadingWeight`, `numberWeight`, `numberTracking`, `numberScale`, `numberVariation`, `kickerWeight`, `kickerTracking`, `kickerTransform`, `quoteWeight`.

```json
"typography": { "preset": "editorial", "numbers": "Inter", "numberWeight": 800 }
```

Rules:
- One preset per document. Do not mix several serif or display fonts.
- Display serifs (`luxury`, `minimal`, `newsroom`) need short titles: under about 8 words.
- `impact` sets titles in capitals: keep them to a few words.
- The `--typography` CLI option and the MCP `typography` parameter override the spec, to compare looks without editing it.

## Design rules

- **One idea per slide.** A title, then one or two blocks. Past 4 blocks or about 90 words, split.
- **The title states the message, not the topic**: "Remote work is declining among managers", not "Managers and remote work". The `kicker` names the section.
- **LinkedIn carousel**: 6 to 10 slides. Slide 1 in `tone: "accent"`, `xl` title, a clear promise. Then one finding per slide. Last slide in `tone: "dark"` with method and a `sources` block.
- **Emphasize one thing only**: `highlight` on one bar, `highlight` on one side of a comparison.
- **Complete chart titles**: what is measured, among whom, in which unit.
- **Short labels**: under 30 characters for a bar or a part.
- Bars always start from zero and a chart has a single unit: factframe enforces it.

## Fixing linter findings

| Code | Fix |
|---|---|
| `fact-no-source`, `unknown-source` | Tie the figure to an existing source. Without a source, drop it. |
| `value-mismatch` | The cell or the formula wins: remove `value`. |
| `fact-no-locator` | Say where to find the figure in the publication. |
| `hard-number` | Declare the figure in `facts` and write `{{id}}`. |
| `parts-sum` | A part is missing: add it, or a sourced "Other" part. |
| `rounded-sum` | Use `"decimals": 1` or mention the rounding in `note`. |
| `mixed-units` | Split the measures into two blocks. |
| `overflow`, `overflow-x` | Shorten the text, remove a block or add a slide. |
| `contrast` | Fix the brand kit colors. |
| `font-too-small`, `too-many-words`, `too-many-items` | Simplify the slide. |
| `label-overlap` | Print fewer values (`"show": "last"`), shorten the labels, or use `"height": "l"`. |
| `mismatched-series` | Give every line the same periods, in the same order. |
| `template-data` | A source still holds a template's example data: replace it with the user's data and source. Never deliver with this warning. |
| `truncated-axis` | The value axis does not start at 0: say so in `note`, or remove `min`. |
| `unknown-icon` | Use one of the close names given, or search with `factframe icons <words>`. |
| `unknown-typography`, `unknown-font` | Use a preset or a font from `factframe typography`, or declare the font in the brand kit. |

Only use `--force` if the user explicitly asks for it.

## Templates

`factframe init <folder> --template <name>` copies a template with example data; `get_template` returns the same spec with its data embedded. Templates: `carousel` (LinkedIn, 6 slides), `post` (square, one key figure), `report` (A4, 2 pages). Use `--format` and `--typography` to adapt them. Every value in a template is an example: replace the data, the sources and the texts.

The user and the team can have their own templates: `factframe templates` lists them with their origin. Project templates live in `.factframe/templates/` (shared through git), personal ones in `~/.factframe/templates/`; a project template wins over a personal one of the same name, and both over a built-in one. `factframe template save <spec> <name> [--global] [--description "…"]` saves a spec with its data files and brand kit, and marks its sources as example data (`--keep-sources` keeps them as they are). `factframe template remove <name> [--global]` deletes one: ask the user first. Before saving a team template, check that its data is not confidential.

## Formats

`linkedin-portrait` 1080×1350 (carousel; post the PDF as a document) · `square` 1080×1080 · `story` 1080×1920 · `slide-16x9` 1920×1080 · `a4-portrait` (PNG ≈ 290 dpi, vector PDF). The `--format` option adapts the same spec.

Outputs: PNG, PDF and HTML by default; `--svg` (one editable SVG per slide) and `--pptx` (an editable PowerPoint deck) on request, or `outputs` over MCP. In the editable files, text stays text and lines break as in the PNG; they use the fonts installed where they are opened.

## Brand kit

`factframe brand brand.json --accent "#1B64BE" [--name "Acme"] [--typography corporate] [--logo logo.png]` creates a kit from one color and prints a contrast report: ✖ is an error the linter will raise on the slides (it names a shade that passes), ⚠ a warning for small accent text. It never overwrites an existing file without `--force`.

`"brand": "brand.json"` points to a file that replaces all or part of `brands/default.json`: `colors` (`background`, `surface`, `text`, `muted`, `line`, `accent`, `onAccent`, `track`, `dim`, `series`), `dark`, `typography` (a preset name or object, as above), `fontFiles`, `logo` (path relative to the brand file). Run `lint` again after any color change: it checks contrast.

To use the brand's own font files, declare them in `fontFiles` and name the family in `typography`:

```json
{
  "typography": { "preset": "corporate", "heading": "Acme Sans" },
  "fontFiles": { "Acme Sans": [ { "file": "fonts/AcmeSans-Bold.woff2", "weight": 700 } ] }
}
```

Only embed fonts whose license allows it.
