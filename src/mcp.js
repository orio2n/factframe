import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { launchBrowser } from './browser.js';
import { FORMATS } from './formats.js';
import { searchIcons } from './icons.js';
import { listTemplates, templateSpec } from './init.js';
import { run, slugify } from './pipeline.js';
import { formatBlocks, formatFormats, formatIssues, formatTemplates, formatTypography } from './report.js';
import { TYPOGRAPHY } from './typography.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));

const INSTRUCTIONS = `factframe makes infographics and carousels (LinkedIn, Instagram, story, 16:9 slide, A4) in which every figure is tied to its source and checked before the PNG and PDF export.
Method: call get_guide before writing your first spec, get_template for a starting point and search_icons for icon names. Write the spec, call check_infographic and fix until there are 0 errors, then call render_infographic and look at the previews before delivering.
Never invent a figure, a source, a URL or a location: without a source, ask the user for it or drop the figure.`;

const MCP_WORKFLOW = `# factframe — guide for the MCP server

You pass the spec to the tools in one of two ways:
- **spec_path**: absolute path of a .json file on the server's machine. "file" sources resolve from its folder.
- **spec**: the JSON object itself. "file" sources resolve from **base_dir**. Without access to the user's files, put the tables in the spec with "data" (see below) and say where the data comes from with "url" or "document".

Working loop:
0. Optionally, **get_template** returns a complete starting spec (carousel, post, report) with its data embedded: replace the data, the sources and the texts.
1. **check_infographic**: checks everything (figures, sources, overflow, contrast) without writing anything. With "previews": true it also returns an image of each slide.
2. Fix every error and every warning, then check again.
3. **render_infographic**: exports the PNGs, the PDF, the HTML and the source notes, then returns a preview of each slide. Look at them: the linter cannot judge whether a slide is clear.
4. Give the user the file paths and the source notes.

To try another look, pass "typography" (a preset name) to either tool without editing the spec.

## Data embedded in the spec

A source can carry its table: the first row is the header, and "cell" reads like Excel (B2 = 2nd column, 2nd row).

\`\`\`json
"sources": {
  "survey": {
    "title": "Exact title of the study",
    "url": "https://…",
    "data": [["mode", "share"], ["Hybrid", 54], ["On site", 31], ["Remote", 15]]
  }
}
\`\`\`

"data" also accepts CSV text. Only copy into "data" values read in the cited source.
`;

function resolveInput({ spec, spec_path: specPath, base_dir: baseDir }) {
  if (spec && specPath) throw new Error('Give either "spec" or "spec_path", not both.');
  if (specPath) return specPath;
  if (spec) return { spec, baseDir };
  throw new Error('Give the spec: "spec" (a JSON object) or "spec_path" (the path of a .json file).');
}

function defaultOutDir(args) {
  if (args.spec_path) return path.join(path.dirname(path.resolve(args.spec_path)), 'out');
  const root = process.env.FACTFRAME_OUT_DIR ?? path.join(os.homedir(), 'factframe');
  return path.join(root, slugify(args.spec?.title ?? 'infographic'));
}

function previewContent(previews) {
  return previews.flatMap(({ slide, png }) => [
    { type: 'text', text: `Slide ${slide}:` },
    { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
  ]);
}

function failure(err) {
  return { isError: true, content: [{ type: 'text', text: `factframe: ${err.message}` }] };
}

const specInput = {
  spec: z.record(z.string(), z.any()).optional()
    .describe('The full spec (title, format, sources, facts, slides). Give it when "spec_path" is not used.'),
  spec_path: z.string().optional()
    .describe('Absolute path of a .json spec file on the server\'s machine. Give it when "spec" is not used.'),
  base_dir: z.string().optional()
    .describe('With "spec": folder used to resolve relative paths of "file" sources and of the brand kit.'),
  format: z.enum(Object.keys(FORMATS)).optional()
    .describe('Overrides the spec\'s format, to adapt the same infographic.'),
  typography: z.enum(Object.keys(TYPOGRAPHY)).optional()
    .describe('Overrides the spec\'s typography preset (fonts and type settings).'),
};

export async function createServer() {
  let browserPromise = null;
  const getBrowser = async () => {
    browserPromise ??= launchBrowser().catch((err) => {
      browserPromise = null;
      throw err;
    });
    const browser = await browserPromise;
    if (browser.isConnected()) return browser;
    browserPromise = null;
    return getBrowser();
  };

  const server = new McpServer({ name: 'factframe', version }, { instructions: INSTRUCTIONS });

  server.registerTool('get_guide', {
    title: 'factframe guide',
    description: 'Returns the spec format, the design rules, the block catalogue, the typography presets, the formats and how to fix each linter finding. Read it before writing a first spec.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => {
    try {
      const reference = await readFile(path.join(ROOT, 'skills', 'factframe', 'reference.md'), 'utf8');
      const text = `${MCP_WORKFLOW}\n${reference}\n## Block catalogue\n\n\`\`\`\n${formatBlocks()}\n\`\`\`\n\n`
        + `## Typography\n\n\`\`\`\n${formatTypography()}\n\`\`\`\n\n## Formats\n\n\`\`\`\n${formatFormats()}\n\`\`\`\n\n`
        + `## Templates (get_template)\n\n\`\`\`\n${formatTemplates(await listTemplates())}\n\`\`\`\n`;
      return { content: [{ type: 'text', text }] };
    } catch (err) {
      return failure(err);
    }
  });

  const templateNames = (await listTemplates()).map((t) => t.name);
  server.registerTool('get_template', {
    title: 'Get a starting template',
    description: 'Returns a complete factframe spec to start from, with its example data embedded in the sources ("data"), so it can be checked and rendered as is. Replace the data, the sources and the texts before delivering. Templates: '
      + `${templateNames.join(', ')}.`,
    inputSchema: {
      template: z.enum(templateNames).describe('Template name.'),
      title: z.string().optional().describe('Title of the new infographic.'),
      format: z.enum(Object.keys(FORMATS)).optional().describe('Format, if different from the template\'s.'),
      typography: z.enum(Object.keys(TYPOGRAPHY)).optional().describe('Typography preset, if different from the template\'s.'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => {
    try {
      const spec = await templateSpec(args.template, { title: args.title, format: args.format, typography: args.typography });
      const list = formatTemplates(await listTemplates());
      const text = `Template "${args.template}". Every value in it is example data: replace each source's "data" (or point "file" at the user's table), its title and its "url" or "document", then the texts.\n\n`
        + `\`\`\`json\n${JSON.stringify(spec, null, 2)}\n\`\`\`\n\nOther templates:\n${list}`;
      return { content: [{ type: 'text', text }], structuredContent: { template: args.template, spec } };
    } catch (err) {
      return failure(err);
    }
  });

  server.registerTool('search_icons', {
    title: 'Search icons',
    description: 'Finds icons (Lucide, about 2,200) by name or theme, for the "icon" property of big-number, stat-grid items, steps items, callout, comparison sides and text items. Icons illustrate a label; they never replace a figure or its source.',
    inputSchema: {
      query: z.string().describe('Words describing the idea, e.g. "money growth", "team", "remote work".'),
      limit: z.number().int().min(1).max(50).optional().describe('Maximum results (default 15).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ query, limit }) => {
    const icons = searchIcons(query, limit ?? 15);
    const text = icons.length
      ? icons.map((i) => `${i.name}: ${i.tags.slice(0, 6).join(', ')}`).join('\n')
      : `No icon matches "${query}". Try a more general word.`;
    return { content: [{ type: 'text', text }], structuredContent: { icons } };
  });

  server.registerTool('check_infographic', {
    title: 'Check an infographic',
    description: 'Checks a factframe spec without exporting anything: figures tied to their sources, values matching their cells, totals, text overflow, contrast, density. Returns the list of findings with the fix to make, and on request a preview of each slide.',
    inputSchema: {
      ...specInput,
      previews: z.boolean().optional().describe('Also return an image of each slide (default: no).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => {
    try {
      const input = resolveInput(args);
      let browser = null;
      let note = '';
      try {
        browser = await getBrowser();
      } catch (err) {
        note = `\n\nNo browser available: only the figure and source checks were run (${err.message.split('\n')[0]}).`;
      }
      const result = await run(input, {
        mode: 'lint',
        format: args.format,
        typography: args.typography,
        browser,
        staticOnly: !browser,
        previews: Boolean(args.previews && browser),
      });
      const verdict = result.ok ? 'No errors: the spec can be exported.' : 'Errors block the export: fix them, then check again.';
      return {
        content: [
          { type: 'text', text: `${formatIssues(result.issues)}\n\n${verdict}${note}` },
          ...previewContent(result.previews),
        ],
        structuredContent: {
          ok: result.ok, format: result.compiled.format.name, typography: result.compiled.typography.preset, issues: result.issues,
        },
      };
    } catch (err) {
      return failure(err);
    }
  });

  server.registerTool('render_infographic', {
    title: 'Export an infographic',
    description: 'Checks, then exports a factframe spec: one PNG per slide, a PDF (the format of a LinkedIn carousel), the HTML, on request editable SVG and PowerPoint files, and source notes tying every figure shown to its cell or page. Refuses to export while the linter finds errors. Returns the file paths and a preview of each slide.',
    inputSchema: {
      ...specInput,
      out_dir: z.string().optional()
        .describe('Output folder. Default: out/ next to the spec, or ~/factframe/<title>/ for a spec passed inline.'),
      name: z.string().optional().describe('Base name of the exported files (default: derived from the title).'),
      outputs: z.array(z.enum(['png', 'pdf', 'html', 'svg', 'pptx'])).optional()
        .describe('Outputs to produce (default: png, pdf, html). "svg" (one per slide) and "pptx" are editable: text stays text. Source notes are always produced.'),
      force: z.boolean().optional()
        .describe('Export despite linter errors. Only when the user explicitly asks for it.'),
      previews: z.boolean().optional().describe('Return an image of each slide (default: yes).'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => {
    try {
      const input = resolveInput(args);
      const outputs = new Set(args.outputs ?? ['png', 'pdf', 'html']);
      const result = await run(input, {
        mode: 'render',
        format: args.format,
        typography: args.typography,
        out: args.out_dir ?? defaultOutDir(args),
        name: args.name,
        force: Boolean(args.force),
        png: outputs.has('png'),
        pdf: outputs.has('pdf'),
        html: outputs.has('html'),
        svg: outputs.has('svg'),
        pptx: outputs.has('pptx'),
        browser: await getBrowser(),
        previews: args.previews !== false,
      });
      const lines = [formatIssues(result.issues)];
      if (result.files.length) {
        lines.push('', 'Exported files:', ...result.files.map((f) => `- ${f}`));
        if (outputs.has('svg') || outputs.has('pptx')) {
          lines.push('', `Editable files use the fonts installed where they are opened: ${result.compiled.typography.families.join(', ')} (free on Google Fonts).`);
        }
      } else {
        lines.push('', 'Export cancelled: errors block the export. Fix them (previews below), then try again.');
      }
      return {
        content: [{ type: 'text', text: lines.join('\n') }, ...previewContent(result.previews)],
        structuredContent: {
          ok: result.ok,
          exported: result.files.length > 0,
          format: result.compiled.format.name,
          typography: result.compiled.typography.preset,
          issues: result.issues,
          files: result.files,
        },
      };
    } catch (err) {
      return failure(err);
    }
  });

  const close = async () => {
    const browser = await browserPromise?.catch(() => null);
    await browser?.close().catch(() => {});
    await server.close().catch(() => {});
  };
  return { server, close };
}

export async function startStdioServer() {
  const { server, close } = await createServer();
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.stdin.on('close', shutdown);
  await server.connect(new StdioServerTransport());
}
