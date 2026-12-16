---
name: carousel
description: Build a sourced LinkedIn carousel end to end from a data file, an online table or a publication, then check it, render it and deliver the PDF with its source notes.
argument-hint: "<data file, link or topic>"
disable-model-invocation: true
---

# Make a LinkedIn carousel

Input: `$ARGUMENTS`

Read [../factframe/SKILL.md](../factframe/SKILL.md) and [../factframe/reference.md](../factframe/reference.md) first: they hold the spec format, the block choice, the design rules and the linter fixes. Below, `factframe` stands for the MCP tools when they are available, else `npx factframe` (or `node <root>/bin/factframe.js` in a clone).

1. **Get the data.**
   - A file (CSV, XLSX): open it, list its sheets, headers and named ranges, and note the exact cells you will cite.
   - A link (online CSV or XLSX, Google Sheet, web page, report): read it. For a page or a PDF, note each value with its page, table or paragraph.
   - Only a topic: ask the user for the sources. Never fill a carousel with figures from memory.
2. **Write the story first**: 6 to 8 slides, one sentence per slide, each one a finding the reader must remember. Usual plan: cover (`tone: accent`), 4 to 6 findings, a closing slide with the method and the `sources` block (`tone: dark`). Show the plan to the user in a few lines if the angle is not obvious; otherwise go on. For several possible angles, suggest `/factframe:ideas`.
3. **Write the spec** in a new folder next to the data, starting from the carousel template (`factframe init <folder> --template carousel`, or a team template from `factframe templates` if one fits). Format `linkedin-portrait`. Choose a typography for the audience (`startup` for social media, `corporate` for B2B, `editorial` for studies). Replace every example source, figure and text.
4. **Check and fix**: `factframe lint` until 0 errors, and deal with each warning as reference.md says.
5. **Render and look**: `factframe render <spec>`, then open every PNG and fix what reads badly (crowded slides, weak titles, too many bars). Render again after each fix.
6. **Deliver**: the PDF (post it as a LinkedIn "document"), the PNGs, and the `*.sources.md` notes. Offer `/factframe:studio` for hand edits and `/factframe:adapt` for other formats.

Rules: every figure comes from a cell, a named range, a located value or a formula; no statistic typed in a text; one idea per slide.
