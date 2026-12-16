---
name: new
description: Start a new factframe infographic from a template (built-in, personal or team), fill it with the user's own data and open the studio.
argument-hint: "[template] [folder]"
disable-model-invocation: true
---

# Start a new infographic

Arguments: `$ARGUMENTS` (optional: a template name, then a folder).

Read [../factframe/SKILL.md](../factframe/SKILL.md) for how to run factframe, and [../factframe/reference.md](../factframe/reference.md) before you edit a spec. Below, `factframe` stands for `npx factframe` (or `node <root>/bin/factframe.js` in a clone of the repository).

1. **Pick the template.** Run `factframe templates`: it lists the built-in templates (`carousel`, `post`, `report`) and the user's own (personal, or shared by the team in `.factframe/templates`). If no template was given, show the list in one short line each and ask which one fits. A team template comes first when one matches the request.
2. **Ask only what is missing**, in one message:
   - the topic and the one thing the reader must remember;
   - the data: a CSV or Excel file, an online table, a Google Sheet, or a publication with page numbers;
   - the folder (default: a short kebab-case name from the topic), and the format or typography if they differ from the template's.
3. **Create the project:** `factframe init <folder> --template <name> --title "<title>"`, plus `--format` or `--typography` when asked. Never use `--force` unless the user asks.
4. **Replace every example.** The template's sources are marked as example data and the linter warns about them (`template-data`). Copy the user's files next to the spec, rewrite the sources, the facts (cells, named ranges, or value + locator) and the texts. Remove slides that the data cannot support rather than keeping example figures. If the user has no data yet, stop here and say which figures the template needs.
5. **Check:** `factframe lint <folder>/infographic.json` until there are 0 errors and no `template-data` warning.
6. **Open the studio** in the background so the user can adjust texts and figures: `factframe studio <folder>/infographic.json --open`. Give them the address it prints, and tell them every change is saved to the spec.
7. **Report** in three lines: the folder, what is in it, and the next step (`/factframe:check`, then `/factframe:export`).

Never invent a figure, a source, a URL or a page number. If a value is missing, ask for it.
