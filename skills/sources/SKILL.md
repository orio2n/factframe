---
name: sources
description: Audit how every figure in a factframe spec is traced to its source, and point out the weak links (vague locators, missing dates, example data, figures that cannot be checked).
argument-hint: "[spec.json]"
disable-model-invocation: true
---

# Audit the sources

Spec: `$ARGUMENTS`

If no spec was given, look for one in the current folder (`infographic.json`, or a `.json` file with `slides` and `facts`); if there are several, ask which one. This command reads and reports; change nothing without the user's agreement.

Below, `factframe` stands for `npx factframe` (or `node <root>/bin/factframe.js` in a clone).

1. **Run** `factframe lint <spec> --static --json` for the figure and source findings, and read the spec.
2. **Build a table**, one row per figure used on a slide: id, value as shown, how it is traced, and a verdict.
   - `cell` or a named range in a file: strong. Open the file and confirm the cell holds what the label says (the right column, the right year, the right unit; a share stored as 0.54 needs `"scale": 100`).
   - `value` with a `locator`: as strong as the locator. "p. 12, table 3" is good; "report" or "website" is not. For a `url` source, check there is an `accessed` date.
   - `formula`: check each input and the arithmetic intent (a change in % divides by the old value; a gap in points subtracts two shares).
   - Online tables and Google Sheets: say that the value is read again at each check and may change.
3. **Check the sources**: each has a readable `title`, a `publisher` and a `date` when it is a publication, and a way to check it (`file`, `url` or `document`). Flag sources marked as template example data and sources declared but never used.
4. **Report**: the table, then the weak links in order of risk, each with the fix (a precise locator, an `accessed` date, a cell instead of a typed value). Mention the `*.sources.md` notes that `render` writes for readers.
5. **Offer** to apply the fixes that need no new information. For anything else (a page number, a missing source), ask the user: never fill it in yourself.
