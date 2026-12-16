---
name: adapt
description: Adapt an existing factframe spec to other formats (square, story, 16:9 slide, A4, LinkedIn portrait) and render each variant with the same figures and sources.
argument-hint: "<spec.json> <format> [format…]"
disable-model-invocation: true
---

# Adapt an infographic to other formats

Arguments: `$ARGUMENTS` (a spec, then one or more formats).

Formats: `linkedin-portrait` (1080×1350), `square` (1080×1080), `story` (1080×1920), `slide-16x9` (1920×1080), `a4-portrait`. If no format was given, ask which ones, and suggest the usual set for the purpose (social media: `square` and `story`; a talk: `slide-16x9`; print: `a4-portrait`).

Below, `factframe` stands for `npx factframe` (or `node <root>/bin/factframe.js` in a clone). Read [../factframe/reference.md](../factframe/reference.md) for the design rules.

For each format:

1. **Try it as it is**: `factframe lint <spec> --format <format>`. The `--format` option changes the size without editing the spec.
2. **If it passes**, render it into its own folder: `factframe render <spec> --format <format> --out out/<format>`. Open the PNGs: a layout can pass the linter and still read badly in another shape (a chart squeezed in a wide slide, a story with empty space).
3. **If it fails or reads badly**, make a variant: copy the spec next to it as `<name>.<format>.json`, set its `format`, and adjust the layout only:
   - `story`: one idea per slide, larger figures, fewer bars (6 at most);
   - `slide-16x9`: the slide is wide but short, so shorten texts, keep one chart per slide and fewer list items;
   - `square`: shorter titles, split crowded slides;
   - `a4-portrait`: merge slides into one or two pages.
   Keep the `sources` and `facts` exactly as they are, so every variant shows the same figures. Lint and render the variant.
4. **Report** a short table: format, spec used (original or variant), output folder, slide count.

Never change a figure or a source to make a layout fit.
