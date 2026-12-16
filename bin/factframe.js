#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { describeBlocks } from '../src/blocks/index.js';
import { FORMATS } from '../src/formats.js';
import { iconSource, searchIcons } from '../src/icons.js';
import { initProject, listTemplates } from '../src/init.js';
import { run } from '../src/pipeline.js';
import { formatBlocks, formatFormats, formatIssues, formatTemplates, formatTypography } from '../src/report.js';
import { FONT_FAMILIES, TYPOGRAPHY } from '../src/typography.js';

const HELP = `factframe — sourced infographics, checked, exported to PNG and PDF

Usage
  factframe init <folder> [options]        Start a new infographic from a template
  factframe preview <spec.json> [--open]   Live preview in the browser, refreshed on every save
  factframe render <spec.json> [options]   Check, then export (PNG + PDF + HTML + source notes)
  factframe lint <spec.json> [options]     Check only (figures, sources, overflow, contrast)
  factframe blocks [--json]                Block catalogue and properties
  factframe formats [--json]               Export formats
  factframe typography [--json]            Typography presets and bundled fonts
  factframe templates [--json]             Templates available to init
  factframe icons <words> [--json]         Find icons by name or theme (e.g. "money growth")
  factframe mcp                            Start the MCP server (stdio) for Claude and other clients

Options
  --out <dir>          Output folder (default: out/ next to the spec)
  --format <name>      Override the spec's format (see "factframe formats")
  --typography <name>  Override the spec's typography (see "factframe typography")
  --name <name>        Base name of the exported files (default: from the title)
  --template <name>    init: template to start from (default: carousel)
  --title <text>       init: title of the new infographic
  --png / --pdf / --html   Export only these outputs (default: these three)
  --svg                One editable SVG per slide (text stays text)
  --pptx               An editable PowerPoint deck (native shapes and text boxes)
  --port <n>           preview: port to serve on (default 4321)
  --open               preview: open the preview in the default browser
  --force              render: export despite linter errors (not recommended);
                       init: overwrite existing files
  --static             lint without a browser: figures and sources only
  --json               JSON output (for agents)
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      format: { type: 'string' },
      typography: { type: 'string' },
      name: { type: 'string' },
      template: { type: 'string' },
      port: { type: 'string' },
      open: { type: 'boolean' },
      title: { type: 'string' },
      png: { type: 'boolean' },
      pdf: { type: 'boolean' },
      html: { type: 'boolean' },
      svg: { type: 'boolean' },
      pptx: { type: 'boolean' },
      force: { type: 'boolean' },
      static: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, specPath] = positionals;
  const print = (data) => process.stdout.write(`${typeof data === 'string' ? data : JSON.stringify(data, null, 2)}\n`);

  if (!command || values.help) return print(HELP);
  if (command === 'blocks') return print(values.json ? describeBlocks() : formatBlocks());
  if (command === 'formats') return print(values.json ? FORMATS : formatFormats());
  if (command === 'typography') return print(values.json ? { presets: TYPOGRAPHY, fonts: FONT_FAMILIES } : formatTypography());
  if (command === 'icons') {
    const query = positionals.slice(1).join(' ');
    if (!query) {
      process.exitCode = 2;
      return print('Give words to search for: factframe icons money growth');
    }
    const found = searchIcons(query, 30);
    if (values.json) return print(found);
    if (!found.length) return print(`No icon matches "${query}". Try a more general word.`);
    return print([`Icons for "${query}" (${iconSource()}, ISC license):`, '',
      ...found.map((i) => `  ${i.name.padEnd(26)} ${i.tags.slice(0, 6).join(', ')}`), '',
      'Use one with "icon": "<name>" in big-number, stat-grid items, steps items, callout, comparison sides or text items.'].join('\n'));
  }

  if (command === 'templates') {
    const templates = await listTemplates();
    return print(values.json ? templates : formatTemplates(templates));
  }

  if (command === 'init') {
    if (!specPath) {
      process.exitCode = 2;
      return print('Give the folder to create: factframe init <folder> [--template carousel]');
    }
    const files = await initProject(specPath, {
      template: values.template, title: values.title, format: values.format, typography: values.typography, force: values.force,
    });
    const rel = (f) => path.relative(process.cwd(), f) || f;
    const spec = rel(files.find((f) => path.basename(f) === 'infographic.json'));
    if (values.json) return print({ ok: true, files });
    return print([
      `Created ${rel(path.resolve(specPath))} from the "${values.template ?? 'carousel'}" template:`,
      ...files.map((f) => `  ${rel(f)}`),
      '',
      'Next:',
      `  1. Put your data in ${rel(path.join(path.resolve(specPath), 'data'))}, then fix the sources and texts in ${spec}.`,
      `  2. factframe lint ${spec}`,
      `  3. factframe render ${spec}`,
    ].join('\n'));
  }

  if (command === 'preview') {
    if (!specPath) {
      process.exitCode = 2;
      return print('Give the spec file: factframe preview <spec.json>');
    }
    const { startPreview } = await import('../src/preview.js');
    const preview = await startPreview(specPath, {
      port: values.port ? Number(values.port) : undefined, open: values.open, format: values.format, typography: values.typography,
    });
    print(`factframe preview: ${preview.url}\nWatching ${path.dirname(path.resolve(specPath))} for changes. Press Ctrl+C to stop.`);
    const stop = () => preview.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return undefined;
  }

  if (command === 'mcp') {
    const { startStdioServer } = await import('../src/mcp.js');
    return startStdioServer();
  }

  if (command !== 'render' && command !== 'lint') {
    process.exitCode = 2;
    return print(`Unknown command "${command}".\n\n${HELP}`);
  }
  if (!specPath) {
    process.exitCode = 2;
    return print(`Give the spec file: factframe ${command} <spec.json>`);
  }

  const only = values.png || values.pdf || values.html || values.svg || values.pptx;
  const result = await run(specPath, {
    mode: command,
    out: values.out,
    format: values.format,
    typography: values.typography,
    name: values.name,
    force: values.force,
    staticOnly: command === 'lint' && values.static,
    png: only ? Boolean(values.png) : true,
    pdf: only ? Boolean(values.pdf) : true,
    html: only ? Boolean(values.html) : true,
    svg: Boolean(values.svg),
    pptx: Boolean(values.pptx),
  });
  process.exitCode = result.ok ? 0 : 1;

  if (values.json) {
    return print({ ok: result.ok, format: result.compiled.format.name, issues: result.issues, files: result.files });
  }
  const rel = (f) => path.relative(process.cwd(), f) || f;
  const { format, typography } = result.compiled;
  const lines = [
    `factframe ${command} — ${rel(result.compiled.file)} (${format.name}, ${typography.preset} typography)`,
    '',
    formatIssues(result.issues, { color: process.stdout.isTTY }),
  ];
  if (result.files.length) {
    lines.push('', 'Exported files:', ...result.files.map((f) => `  ${rel(f)}`));
    if (values.pptx || values.svg) lines.push('', fontNote(typography));
  } else if (command === 'render' && !result.ok) {
    lines.push('', 'Export cancelled: fix the errors above (or use --force to export anyway).');
  }
  return print(lines.join('\n'));
}

/** Editable exports use the fonts installed on the computer that opens them. */
function fontNote(typography) {
  return `Editable files use the fonts installed on the computer: install ${typography.families.join(', ')} `
    + '(free on Google Fonts) for an exact match.';
}

main().catch((err) => {
  process.exitCode = 2;
  process.stderr.write(`factframe: ${err.message}\n`);
});
