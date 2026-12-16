# Changelog

All notable changes to factframe are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

- `table` block: row labels and up to 5 columns of figures, each cell read from its source; one column can be drawn as bars; rows can be sorted and highlighted.
- `ranking` block: items in order with their rank and a bar; with `previous`, the places gained or lost since an earlier period; `top`, `order: "asc"` and shared ranks for ties.
- Source notes list the values used only in calculations (formula inputs, earlier ranks) in their own section, so a computed figure can be traced back to its cells.
- Claude Code plugin commands: `/factframe:new`, `carousel`, `post`, `report`, `ideas`, `check`, `adapt`, `export`, `brand`, `template`, `studio` and `sources`, each running a whole task from one line.
- Personal and team templates: `factframe template save <spec> <name>` copies a spec with its data files, brand kit, logo and fonts into `.factframe/templates/` (the project, shared through git) or `~/.factframe/templates/` (`--global`), with its sources marked as example data; `factframe template remove`; `factframe templates` and `init --template` find them.
- `factframe brand <file> --accent <#hex>`: a brand kit derived from one color (light and dark palettes, chart series, text on accent), with a contrast report that names a passing shade when a check fails.
- `factframe studio`: a visual editor in the browser. Double-click a text on a slide to rewrite it; click a block to edit its settings in a form built from the spec schema; add, move, duplicate and delete slides and blocks; create figures by clicking cells of the data tables; change format, typography and footer; undo and redo. Every change is written to the spec file. `preview` is an alias.
- Guided `factframe init`: without a folder, it asks for the template, folder, title, format and typography, then can open the live preview.
- `factframe doctor`: checks Node.js, the browser, fonts, icons and a test render, and says how to fix what fails.
- JSON Schema of the spec (`schema/spec.schema.json`, `factframe schema`): autocompletion and checks in editors; `init` copies it next to the new spec.
- "Did you mean …?" suggestions for typos in block types, properties, values, fact and source ids, formats, typography presets, fonts, templates and chart labels.
- JSON syntax errors give the line, the column, the line itself and the likely cause (trailing comma, comment, single quotes, missing comma).
- Getting-started guide (`docs/getting-started.md`).
- `factframe preview`: a local live preview that re-renders and re-checks on every save of the spec, its data files or its brand kit.
- Open-source project files: Apache 2.0 license, contributing guide, code of conduct, security policy, credits, continuous integration.
- Claude Code plugin marketplace: `claude plugin marketplace add orio2n/factframe`.

## 0.1.0 — first public version

### Added

- JSON spec with sources, facts and slides; facts read from CSV or XLSX cells (named ranges included), from online tables and Google Sheets, from located values in publications, or computed from formulas.
- 14 blocks: title, text, callout, big-number, stat-grid, pictogram, bar-chart, line-chart, donut, comparison, steps, timeline, quote, sources.
- Linter: unsourced or mismatched figures, sums that do not add up, mixed units, hard-coded numbers, overflow, contrast, font size, density, overlapping chart labels, template data left in a spec.
- Exports: PNG, PDF, HTML, editable SVG and PowerPoint, and source notes (Markdown and JSON) that tie every figure shown to its cell or page.
- Formats: LinkedIn carousel, square post, story, 16:9 slide, A4.
- 16 bundled open-source fonts and 11 typography presets; about 2,200 Lucide icons.
- Templates (carousel, post, report) and `factframe init`.
- MCP server with five tools, and a Claude skill.
