---
name: post
description: Make a single square post built around one key figure, tied to its source, checked and rendered.
argument-hint: "<the figure, or a data file or link>"
disable-model-invocation: true
---

# Make a key-figure post

Input: `$ARGUMENTS`

Read [../factframe/SKILL.md](../factframe/SKILL.md) and [../factframe/reference.md](../factframe/reference.md) first. Below, `factframe` stands for the MCP tools when they are available, else `npx factframe` (or `node <root>/bin/factframe.js` in a clone).

1. **Find the one figure.** If the input is a file or a link, read it and propose the strongest figure in one sentence (what it is, where it is: cell, page or table). If the input is a figure without a source, ask where it comes from. Never post a figure you cannot trace.
2. **Start from the post template**: `factframe init <folder> --template post`. Format `square` (1080×1080); add `--format story` only if the user wants a story.
3. **One slide, three parts:**
   - a title that states the finding as a sentence;
   - the figure: `big-number` (with an icon if it helps), or `pictogram` for a share of a population ("54 out of 100");
   - one line of context: a comparison with a reference, or the change since the last period, written with a `formula` fact.
   Keep the footer: it carries the source.
4. **Check, render, look**: `factframe lint`, then `factframe render`, then open the PNG. The figure must be readable at phone size.
5. **Deliver** the PNG and the source notes, with a suggested caption for the post (2 to 3 sentences, the source named at the end).
