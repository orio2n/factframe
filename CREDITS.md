# Credits

factframe is built on open-source work. Thank you to their authors.

## Bundled with factframe

| What | License | Where |
|---|---|---|
| [Lucide](https://lucide.dev) icons (about 2,200 icon shapes and their search tags) | ISC | `src/vendor/lucide/` (license included) |
| Fonts from [Fontsource](https://fontsource.org): Inter, Manrope, DM Sans, Source Sans 3, Archivo, Space Grotesk, Bricolage Grotesque, Nunito, Fredoka, Oswald, Fraunces, Source Serif 4, Playfair Display, DM Serif Display, Instrument Serif, JetBrains Mono | SIL Open Font License 1.1 | installed from npm, embedded in rendered pages |

## Dependencies

| Package | License | Used for |
|---|---|---|
| [Playwright](https://playwright.dev) | Apache 2.0 | Rendering, linting and exporting in Chromium |
| [ExcelJS](https://github.com/exceljs/exceljs) | MIT | Reading XLSX workbooks |
| [PptxGenJS](https://gitbrent.github.io/PptxGenJS/) | MIT | Writing PowerPoint decks |
| [JSZip](https://stuk.github.io/jszip/) | MIT (or GPL-3.0) | Fixing up the PowerPoint files |
| [Model Context Protocol SDK](https://github.com/modelcontextprotocol/typescript-sdk) | MIT | The MCP server |
| [Zod](https://zod.dev) | MIT | MCP tool schemas |

## Inspiration

[HyperFrames](https://github.com/heygen-com/hyperframes), which lets agents write videos in HTML. factframe does the same for still infographics, and adds the checks that keep every figure tied to its source.
