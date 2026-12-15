#!/usr/bin/env node
// Renders the specimen slide in every typography preset into docs/typography/<preset>.png,
// plus an overview sheet, docs/typography-presets.png.
// Usage: node scripts/typography-specimens.js [maxSize]
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../src/browser.js';
import { run } from '../src/pipeline.js';
import { formatIssues } from '../src/report.js';
import { escapeHtml } from '../src/text.js';
import { TYPOGRAPHY } from '../src/typography.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const spec = path.join(ROOT, 'examples', 'typography-specimen', 'infographic.json');
const docs = path.join(ROOT, 'docs');
const maxSize = Number(process.argv[2] ?? 540);
const COLUMNS = 4;
const TILE = 360;

await mkdir(path.join(docs, 'typography'), { recursive: true });
const browser = await launchBrowser();
let failed = false;
try {
  const tiles = [];
  for (const [preset, t] of Object.entries(TYPOGRAPHY)) {
    const result = await run(spec, { mode: 'lint', typography: preset, browser, previews: { maxSize } });
    if (result.issues.length) {
      failed ||= !result.ok;
      process.stdout.write(`${preset}:\n${formatIssues(result.issues)}\n`);
    }
    const png = result.previews[0].png;
    await writeFile(path.join(docs, 'typography', `${preset}.png`), png);
    tiles.push({ preset, fonts: [...new Set([t.heading, t.body])].join(' / '), png });
    process.stdout.write(`docs/typography/${preset}.png\n`);
  }

  const html = `<body style="margin:0;padding:16px;background:#e9e7e1;width:max-content;font:14px system-ui,sans-serif;color:#222">
<div style="display:grid;grid-template-columns:repeat(${COLUMNS},${TILE}px);gap:16px">
${tiles.map((tile) => `<figure style="margin:0"><img src="data:image/png;base64,${tile.png.toString('base64')}" width="${TILE}" style="display:block;border-radius:6px">
<figcaption style="padding:6px 2px 0"><b>${escapeHtml(tile.preset)}</b> · ${escapeHtml(tile.fonts)}</figcaption></figure>`).join('\n')}
</div></body>`;
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.screenshot({ path: path.join(docs, 'typography-presets.png'), fullPage: true });
  await page.close();
  process.stdout.write('docs/typography-presets.png\n');
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
