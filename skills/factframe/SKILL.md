---
name: factframe
description: Creates sourced infographics and carousels (LinkedIn, Instagram, story, 16:9 slide, A4) in which every figure is tied to its source and checked by a linter before the PNG and PDF export. Use it when asked for an infographic, a LinkedIn carousel, a key-figures visual, or a visual summary of a study, a report, an Excel or CSV file.
---

# factframe: infographics where every figure can be checked

You write no HTML and no coordinates. You write a **JSON spec**: sources, figures ("facts") tied to those sources, then slides made of blocks. factframe reads the figures from their files, lays them out, checks everything in a real browser, then exports.

The golden rule: **no figure appears without a source.** If a figure has no source, ask the user for it or drop it. Never invent a value, a URL or a location.

**Before writing your first spec, read [reference.md](reference.md)** (in this skill's folder): spec format, block choice, typography, design rules and linter fixes.

## Running the tool

If the `factframe` MCP tools are available (`get_guide`, `get_template`, `search_icons`, `check_infographic`, `render_infographic`), use them: they return a preview of each slide directly. Otherwise, use the CLI.

Run the CLI with `npx factframe` (Node.js 20.11 or later). In a clone of the repository, use `node <root>/bin/factframe.js` instead, where `<root>` is the folder that contains `skills/`, after `npm install` in `<root>`.

```bash
npx factframe templates                              # built-in templates, plus the user's and the team's
npx factframe init my-carousel --template carousel   # start from a template (carousel, post, report, or a saved one)
npx factframe studio my-carousel/infographic.json    # visual editor for the user: texts, blocks, figures, design
npx factframe blocks                                 # block catalogue and properties
npx factframe typography                             # typography presets and bundled fonts
npx factframe icons team growth                      # find icon names
npx factframe lint spec.json                         # check (add --json for structured output)
npx factframe render spec.json                       # check, then export into out/ (add --pptx --svg for editable files)
npx factframe brand brand.json --accent "#1B64BE"    # brand kit from one color, with a contrast report
npx factframe template save spec.json monthly-survey # save a spec as a team template (--global: personal)
```

Rendering uses Chromium: Playwright's own, or Chrome or Edge installed on the machine. If none is found, run `npx playwright install chromium`.

## Method

1. **Gather the data.** A file provided (CSV, XLSX, an online table or a Google Sheet): cite its cells or its named ranges. A publication or a web page: copy the value and say where it is. A computed figure (gap, change, total): write its formula, do not compute it yourself.
2. **Write the message before the form.** One sentence per slide: what the reader must remember. It becomes the title.
3. **Pick a typography preset** that fits the audience (see reference.md), unless the brand kit already sets one.
4. **Write the spec** (see reference.md), next to the data files. To start faster, copy a template (`init`, or `get_template` over MCP) and replace **all** of its example data, sources and texts: nothing from a template may reach the final infographic.
5. **`lint`, then fix** until there are 0 errors. Deal with warnings too: each one points to a real defect.
6. **`render`, then look at every PNG** with the image reading tool before delivering. The linter checks figures, overflow and contrast; it does not judge whether a slide is clear.
7. **Deliver** the PNGs (or the PDF for a LinkedIn carousel) **and** the source notes `*.sources.md`. To let the user adjust the result themselves, suggest `npx factframe studio <spec.json> --open`: they can rewrite texts, move blocks and pick figures from the tables without editing JSON, and every figure stays tied to its source. If the user wants to edit the design themselves, add `--pptx` (PowerPoint, Keynote, Google Slides) or `--svg` (Figma, Illustrator): text stays text. Tell them to fix figures in the spec, not in those files.

## Commands

In Claude Code, the plugin adds commands that run a whole task. Suggest the right one when it fits the user's request:

| Command | What it does |
|---|---|
| `/factframe:new [template] [folder]` | Start from a template (built-in, personal or team), fill it with the user's data, open the studio |
| `/factframe:carousel <data or link>` | A LinkedIn carousel end to end |
| `/factframe:post <figure or data>` | One square post around a key figure |
| `/factframe:report <data or publication>` | A printable A4 summary |
| `/factframe:ideas <data>` | Three storylines from a table, before writing anything |
| `/factframe:check [spec]` | Lint, fix every finding without touching a figure, look at the slides |
| `/factframe:adapt <spec> <formats>` | Variants for other formats, same figures |
| `/factframe:export [spec] [outputs]` | PNG, PDF, HTML, SVG or PowerPoint, with the source notes |
| `/factframe:brand <#hex> [name]` | A brand kit from one color, checked for contrast and applied |
| `/factframe:template list\|save\|use\|remove` | Personal and team templates |
| `/factframe:studio [spec]` | Open the visual editor |
| `/factframe:sources [spec]` | Audit how each figure is traced |
