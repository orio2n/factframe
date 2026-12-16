# Changelog

All notable changes to factframe are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## Unreleased

### Added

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
