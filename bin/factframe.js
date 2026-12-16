#!/usr/bin/env node
import { stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { describeBlocks } from '../src/blocks/index.js';
import { FORMATS } from '../src/formats.js';
import { iconSource, searchIcons } from '../src/icons.js';
import { initProject, listTemplates, removeTemplate, saveTemplate } from '../src/init.js';
import { run } from '../src/pipeline.js';
import { formatBlocks, formatFormats, formatIssues, formatTemplates, formatTypography } from '../src/report.js';
import { FONT_FAMILIES, TYPOGRAPHY } from '../src/typography.js';

const HELP = `factframe — infographics where every figure is tied to its source

Start here
  factframe init                           Guided: pick a template, a format and a typography
  factframe studio <spec.json> --open      Edit in the browser: texts, blocks, slides, figures, design
  factframe render <spec.json>             Check, then export PNG + PDF + HTML + source notes
  factframe doctor                         Check that this computer has what factframe needs

All commands
  factframe init [<folder>] [options]      Start a new infographic from a template
  factframe studio <spec.json> [--open]    Visual editor and live preview (alias: preview)
  factframe render <spec.json> [options]   Check, then export
  factframe lint <spec.json> [options]     Check only (figures, sources, overflow, contrast)
  factframe blocks [--json]                Block catalogue and properties
  factframe formats [--json]               Export formats
  factframe typography [--json]            Typography presets and bundled fonts
  factframe templates [--json]             Templates available to init (built-in, personal, project)
  factframe template save <spec> <name>    Save a spec as a template (--global for all your projects)
  factframe template remove <name>         Remove a project template (--global: a personal one)
  factframe brand <file> --accent <#hex>   Create a brand kit from one color (--name, --typography, --logo)
  factframe icons <words> [--json]         Find icons by name or theme (e.g. "money growth")
  factframe schema [--out <file>]          JSON Schema of a spec, for autocompletion in editors
  factframe doctor [--json]                Check Node.js, the browser, fonts and a test render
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
  --port <n>           studio: port to serve on (default 4321)
  --open               studio: open it in the default browser
  --force              render: export despite linter errors (not recommended);
                       init: overwrite existing files
  --static             lint without a browser: figures and sources only
  --description <text> template save: what the template is for
  --global             template: personal template, kept in ~/.factframe/templates
  --keep-sources       template save: keep the sources as they are (not marked as example data)
  --accent <#hex>      brand: the brand color
  --logo <file>        brand: logo shown in the footer
  --json               JSON output (for agents)

Guide: https://github.com/orio2n/factframe/blob/main/docs/getting-started.md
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
      description: { type: 'string' },
      global: { type: 'boolean' },
      'keep-sources': { type: 'boolean' },
      accent: { type: 'string' },
      logo: { type: 'string' },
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

  if (command === 'schema') {
    const { specSchema } = await import('../src/schema.js');
    const text = `${JSON.stringify(specSchema(), null, 2)}\n`;
    if (!values.out) return print(text.trimEnd());
    await writeFile(values.out, text);
    return print(`Wrote ${values.out}`);
  }

  if (command === 'template') {
    const [, action, first, second] = positionals;
    const rel = (f) => path.relative(process.cwd(), f) || f;
    if (action === 'save') {
      if (!first || !second) {
        process.exitCode = 2;
        return print('Usage: factframe template save <spec.json> <name> [--global] [--description "…"]');
      }
      const saved = await saveTemplate(first, second, { global: values.global, description: values.description, force: values.force, keepSources: values['keep-sources'] });
      if (values.json) return print(saved);
      return print([
        `Saved the ${saved.origin} template "${second}" in ${rel(saved.dir)}:`,
        ...saved.files.map((f) => `  ${rel(f)}`),
        '',
        `Start from it: factframe init <folder> --template ${second}`,
        saved.origin === 'project' ? 'Commit .factframe/templates to share it with your team.' : 'It is available in all your projects.',
      ].join('\n'));
    }
    if (action === 'remove') {
      if (!first) {
        process.exitCode = 2;
        return print('Usage: factframe template remove <name> [--global]');
      }
      return print(`Removed ${rel(await removeTemplate(first, { global: values.global }))}`);
    }
    if (!action || action === 'list') {
      const templates = await listTemplates();
      return print(values.json ? templates : formatTemplates(templates));
    }
    process.exitCode = 2;
    return print(`Unknown action "${action}": use factframe template save | remove | list.`);
  }

  if (command === 'brand') {
    if (!specPath || !values.accent) {
      process.exitCode = 2;
      return print('Usage: factframe brand <brand.json> --accent "#1B64BE" [--name "Acme"] [--typography corporate] [--logo logo.png]');
    }
    if (!values.force && await stat(specPath).then(() => true, () => false)) {
      process.exitCode = 2;
      return print(`${specPath} already exists. Use --force to replace it.`);
    }
    const { brandFromAccent } = await import('../src/brand-kit.js');
    const { brand, checks } = await brandFromAccent({ accent: values.accent, name: values.name ?? values.title, typography: values.typography, logo: values.logo });
    await writeFile(specPath, `${JSON.stringify(brand, null, 2)}\n`);
    if (values.json) return print({ file: specPath, brand, checks });
    const paint = (code, text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
    return print([
      `Wrote ${specPath} (accent ${brand.colors.accent}, text on accent ${brand.colors.onAccent}).`,
      '',
      ...checks.map((c) => `  ${c.ok ? paint(32, '✔') : c.level === 'warning' ? paint(33, '⚠') : paint(31, '✖')} ${c.what}: ${c.ratio}:1 (needs ${c.needed}:1)${c.fix ? ` → ${c.fix}` : ''}`),
      '',
      `Use it in a spec: "brand": "${specPath.replace(/\\/g, '/')}". The linter checks every slide's contrast again.`,
    ].join('\n'));
  }

  if (command === 'templates') {
    const templates = await listTemplates();
    return print(values.json ? templates : formatTemplates(templates));
  }

  if (command === 'init') {
    let answers = {
      folder: specPath, template: values.template, title: values.title, format: values.format, typography: values.typography, preview: false,
    };
    if (!specPath) {
      if (!process.stdin.isTTY || !process.stdout.isTTY || values.json) {
        process.exitCode = 2;
        return print('Give the folder to create: factframe init <folder> [--template carousel]');
      }
      const { askInit } = await import('../src/wizard.js');
      answers = await askInit();
    }
    const files = await initProject(answers.folder, { ...answers, force: values.force });
    if (values.json) return print({ ok: true, files });
    const rel = (f) => path.relative(process.cwd(), f) || f;
    const folder = path.resolve(answers.folder);
    const spec = rel(path.join(folder, 'infographic.json'));
    const role = (f) => (f.endsWith('infographic.json') ? 'the spec: texts, figures and slides'
      : f.endsWith('.schema.json') ? 'autocompletion and checks in your editor'
        : /[\\/]brand[\\/]/.test(f) ? 'brand kit: colors, typography, logo' : 'example data: replace it with yours');
    print([
      '',
      `Created ${rel(folder)} from the "${answers.template ?? 'carousel'}" template:`,
      ...files.map((f) => `  ${rel(f).padEnd(Math.max(...files.map((x) => rel(x).length)) + 2)}${role(f)}`),
      '',
      'Next:',
      `  factframe studio ${spec} --open    edit in the browser, with a live preview`,
      `  factframe render ${spec}           PNG, PDF and source notes in ${rel(path.join(folder, 'out'))}`,
      '',
      'Guide: https://github.com/orio2n/factframe/blob/main/docs/getting-started.md',
    ].join('\n'));
    if (!answers.preview) return undefined;
    const { startPreview } = await import('../src/preview.js');
    const preview = await startPreview(path.join(folder, 'infographic.json'), { open: true });
    print(`\nfactframe studio: ${preview.url} (Ctrl+C to stop)`);
    const stop = () => preview.close().then(() => process.exit(0));
    process.on('SIGINT', stop);
    process.on('SIGTERM', stop);
    return undefined;
  }

  if (command === 'doctor') {
    const { diagnose } = await import('../src/doctor.js');
    const checks = await diagnose();
    const ok = checks.every((c) => c.ok);
    process.exitCode = ok ? 0 : 1;
    if (values.json) return print({ ok, checks });
    const paint = (code, text) => (process.stdout.isTTY ? `\x1b[${code}m${text}\x1b[0m` : text);
    return print([
      'factframe doctor',
      '',
      ...checks.map((c) => `  ${c.ok ? paint(32, '✔') : paint(31, '✖')} ${c.name.padEnd(12)} ${c.detail}${c.fix ? `\n    ${paint(2, `→ ${c.fix}`)}` : ''}`),
      '',
      ok ? 'All good. Start with: factframe init' : 'Fix the items above, then run factframe doctor again.',
    ].join('\n'));
  }

  if (command === 'preview' || command === 'studio') {
    if (!specPath) {
      process.exitCode = 2;
      return print(`Give the spec file: factframe ${command} <spec.json>`);
    }
    const { startPreview } = await import('../src/preview.js');
    const preview = await startPreview(specPath, {
      port: values.port ? Number(values.port) : undefined, open: values.open, format: values.format, typography: values.typography,
    });
    print(`factframe studio: ${preview.url}\nEdit in the browser, or in your editor: every save refreshes the slides. Press Ctrl+C to stop.`);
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
