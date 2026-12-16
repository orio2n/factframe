---
name: report
description: Make a printable A4 summary (one to three pages) of a study or a data file, with key figures, charts, method and sources.
argument-hint: "<data file, link or publication>"
disable-model-invocation: true
---

# Make an A4 report

Input: `$ARGUMENTS`

Read [../factframe/SKILL.md](../factframe/SKILL.md) and [../factframe/reference.md](../factframe/reference.md) first. Below, `factframe` stands for the MCP tools when they are available, else `npx factframe` (or `node <root>/bin/factframe.js` in a clone).

1. **Read the material** and list the figures it supports, each with its cell, named range or page. If the input is only a topic, ask for the sources.
2. **Plan the pages** (2 by default, 3 at most):
   - page 1: title, a `stat-grid` of 3 to 6 key figures, then the main chart (`line-chart` for a trend, `bar-chart` for a ranking, `donut` for parts of a whole);
   - page 2: the breakdowns or comparisons (a `table` when the reader needs to look up several figures per group, a `ranking` for an order), a `callout` with the conclusion, the method in one `text` block, then the `sources` block.
3. **Start from the report template**: `factframe init <folder> --template report` (or a team template from `factframe templates`). Format `a4-portrait`. Typography: `institutional` for the public sector and health, `corporate` for business, `editorial` for a study. If the user has a brand kit, set `"brand"`.
4. **Replace every example** source, figure and text, then `factframe lint` until 0 errors.
5. **Render and look**: `factframe render <spec>`. The PDF is vector and prints well; open the PNGs to check the layout of each page.
6. **Deliver** the PDF and the source notes. Mention `--pptx` if the user wants to paste the pages into a deck.
