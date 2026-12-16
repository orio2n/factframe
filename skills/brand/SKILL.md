---
name: brand
description: Create a factframe brand kit from one color (and optionally a name, a typography and a logo), check its contrast and apply it to the user's infographics.
argument-hint: "<#hex color> [name] [typography] [logo file]"
disable-model-invocation: true
---

# Create a brand kit

Arguments: `$ARGUMENTS`

A brand kit is a JSON file with the colors, the typography, the logo and the font files used by every slide. factframe derives a full palette from one accent color and checks that every text stays readable on it.

Below, `factframe` stands for `npx factframe` (or `node <root>/bin/factframe.js` in a clone). Read the "Brand kit" section of [../factframe/reference.md](../factframe/reference.md).

1. **Gather**: the accent color as a hex code (ask for it if missing; if the user gives a color name or a website, ask for the exact code rather than guessing), the brand name, a typography preset (`factframe typography` lists them; suggest one that fits the brand's audience), and the logo file if there is one.
2. **Create the kit**: `factframe brand brand.json --accent "<#hex>" --name "<name>" --typography <preset> --logo <file>`. Put it next to the spec, or in a shared folder if several projects will use it. It refuses to replace an existing file: use `--force` only if the user agrees to overwrite it.
3. **Read the contrast report** it prints:
   - ✖ (error): the color is too light (or too dark) for figures or text. Say which check failed and propose the fix it prints, usually a darker shade; offer to create the kit again with it.
   - ⚠ (warning): small text in the accent color may be hard to read. Fine for most uses; say so.
4. **Apply it**: set `"brand": "brand.json"` (path relative to the spec) in the spec or specs the user names. Remove a `typography` set in the spec if the brand's should apply.
5. **Check**: `factframe lint <spec>`, then `factframe render <spec>` and look at the PNGs, especially the cover (`tone: accent`) and the closing slide (`tone: dark`).
6. **Offer** to save the result as a team template with `/factframe:template save`, so new projects start with the brand.

To use the brand's own font files, add them to `fontFiles` and name the family in `typography`, as reference.md shows. Check that the font's license allows embedding.
