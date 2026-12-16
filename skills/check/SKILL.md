---
name: check
description: Run the factframe linter on a spec, fix every finding without changing or inventing a figure, then render and look at each slide.
argument-hint: "[spec.json]"
disable-model-invocation: true
---

# Check and fix an infographic

Spec: `$ARGUMENTS`

If no spec was given, look for one in the current folder and its subfolders (`infographic.json`, or a `.json` file with `slides` and `facts`). If there are several, ask which one.

Read [../factframe/reference.md](../factframe/reference.md), section "Fixing linter findings". Below, `factframe` stands for the `check_infographic` MCP tool when it is available, else `npx factframe` (or `node <root>/bin/factframe.js` in a clone).

1. **Run** `factframe lint <spec> --json`. Group the findings by slide.
2. **Fix them one by one**, errors first, then warnings, using the fix that reference.md gives for each code. Typical fixes: shorten a title, split a slide, sort a bar chart, add a `locator`, replace a typed number with `{{fact}}`, pick a darker brand color.
3. **Never change a value to make a check pass.** If a figure does not match its source, or a source is missing, stop and ask the user. Do not invent a URL, a page or a cell. A `template-data` warning means example data is still in the spec: ask the user for theirs.
4. **Run the linter again** until there are 0 errors. Leave a warning only when you can say why it does not apply, and say it.
5. **Render and look**: `factframe render <spec>`, then open every PNG. The linter checks figures, overflow and contrast, not whether a slide is clear: fix titles that do not say the finding, crowded charts, and slides with two ideas.
6. **Report**: what you fixed (one line per change), what is left and why, and where the exports are.
