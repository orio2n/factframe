---
name: ideas
description: Read a data file, an online table or a publication and propose three storylines for an infographic, each with its slides and the exact figures it would use. Writes nothing until the user picks one.
argument-hint: "<data file or link>"
disable-model-invocation: true
---

# Propose storylines from the data

Input: `$ARGUMENTS`

Read [../factframe/reference.md](../factframe/reference.md) for the blocks you can use. Do not create any file in this step.

1. **Read the data.** For a workbook: every sheet, its headers, its named ranges and the size of each table. For a CSV or an online table: its columns and rows. For a publication: its tables and key paragraphs, with page numbers. If the input is empty or only a topic, ask for the data.
2. **Find what is worth telling**: the largest and smallest values, the strongest changes over time, the gaps between groups, a share that surprises, a ranking that moves. Check each one against the data, do not guess.
3. **Propose three storylines**, each with:
   - an angle in one line and the title of the cover;
   - the audience and format it suits best (carousel, post, A4 report, 16:9 slide);
   - its slides, one line each: the message, the block (`big-number`, `bar-chart`, `line-chart`, `comparison`…) and the figures it uses with their cells or pages;
   - what is missing or fragile (a small sample, a year without data, a computed figure).
   Make the three angles really different, for example: the headline figure, the change over time, the gap between groups.
4. **Recommend one** in a sentence and ask which to build. Then follow `/factframe:carousel`, `/factframe:post` or `/factframe:report` with the chosen plan.

Only use values that are in the data. If a storyline needs a figure the data does not have, say so instead of filling it.
