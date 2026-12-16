---
name: studio
description: Open the factframe studio, a visual editor in the browser where the user edits texts, slides, blocks, figures and design while every figure stays tied to its source.
argument-hint: "[spec.json]"
disable-model-invocation: true
---

# Open the studio

Spec: `$ARGUMENTS`

If no spec was given, look for one in the current folder and its subfolders (`infographic.json`, or a `.json` file with `slides` and `facts`). If there are several, ask which one. If there is none, offer `/factframe:new`.

1. **Start it in the background**, because it keeps running: `npx factframe studio <spec> --open` (or `node <root>/bin/factframe.js studio <spec> --open` in a clone). Add `--port <n>` if port 4321 is taken. It opens the user's browser; give them the address it prints too.
2. **Tell the user what they can do**, in a few lines:
   - double-click a text on a slide to rewrite it;
   - click a block to change its settings; add, move, duplicate or delete slides and blocks;
   - in **Figures**, click a cell of a data table to create a figure from it;
   - in **Design**, change the format and the typography;
   - **Checks** shows the linter's findings as they edit; Ctrl+Z and Ctrl+Y undo and redo.
   Every change is saved to the spec file at once.
3. **While it runs**, the spec file changes under you. Read it again before you edit it, and keep your own edits small: the studio reloads when the file changes.
4. **When the user is done**, stop the studio process you started, run `npx factframe lint <spec>`, and offer `/factframe:export`.
