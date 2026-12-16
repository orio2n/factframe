---
name: export
description: Export a checked factframe spec to PNG, PDF, HTML, editable SVG or PowerPoint, and list the files with their source notes.
argument-hint: "[spec.json] [png pdf html svg pptx]"
disable-model-invocation: true
---

# Export an infographic

Arguments: `$ARGUMENTS` (a spec, then the outputs wanted).

If no spec was given, look for one in the current folder (`infographic.json`, or a `.json` file with `slides` and `facts`); if there are several, ask which one. If no output was given, export the default set: PNG, PDF and HTML.

Below, `factframe` stands for the `render_infographic` MCP tool (its `outputs` option) when it is available, else `npx factframe` (or `node <root>/bin/factframe.js` in a clone).

1. **Render**: `factframe render <spec>` with the flags for the outputs asked: `--png`, `--pdf`, `--html`, `--svg` (one editable SVG per slide, for Figma or Illustrator), `--pptx` (an editable deck for PowerPoint, Keynote or Google Slides). Add `--format <name>` or `--out <dir>` if the user asks.
2. **If the linter blocks the export**, do not add `--force`. Fix the findings as `/factframe:check` does, or tell the user what blocks it. Use `--force` only if the user explicitly asks, and say what is wrong in the files.
3. **Look at the PNGs** before you deliver them.
4. **List what was written**: the folder, then each file with its use (PDF: post it as a LinkedIn document or print it; PNG: one image per slide; HTML: a self-contained page; SVG and PPTX: editable). Always include the `*.sources.md` notes, which tie each figure to its cell or page.
5. **For SVG and PPTX**, remind the user that text stays text and uses the fonts installed where the file is opened, and that figures must be changed in the spec, then exported again, so they stay tied to their source.
