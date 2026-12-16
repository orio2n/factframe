#!/usr/bin/env node
// Renders the images of the docs: docs/logo.png, docs/showcase.png (slides from the examples)
// and docs/studio.png (the studio editing a spec, with a block selected).
// Usage: node scripts/showcase.js
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchBrowser } from '../src/browser.js';
import { run } from '../src/pipeline.js';
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import { startPreview } from '../src/preview.js';
import { bundledFontFaces } from '../src/typography.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const docs = path.join(ROOT, 'docs');
const example = (name) => path.join(ROOT, 'examples', name, 'infographic.json');

// Slides shown in the showcase: [spec, slide number, options].
const PICKS = [
  [example('hybrid-work-survey'), 1, {}],
  [example('hybrid-work-survey'), 4, {}],
  [example('hybrid-work-survey'), 3, { typography: 'editorial' }],
  [example('hybrid-work-survey'), 7, { typography: 'startup' }],
  [example('hybrid-work-survey'), 6, { typography: 'institutional' }],
];

const browser = await launchBrowser();
try {
  const shots = [];
  for (const [spec, slide, options] of PICKS) {
    const result = await run(spec, { mode: 'lint', browser, previews: { maxSize: 700 }, ...options });
    if (!result.ok) throw new Error(`${spec}: ${result.issues.filter((i) => i.level === 'error').map((i) => i.message).join('; ')}`);
    shots.push(result.previews.find((p) => p.slide === slide).png.toString('base64'));
  }
  const inter = await bundledFontFaces('Inter');
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1 });

  await page.setContent(`<style>${inter}
    body { margin: 0; }
    .row { width: 1600px; box-sizing: border-box; background: linear-gradient(160deg, #eef0f4, #dfe3ea); display: flex; justify-content: center; align-items: center; gap: 22px; padding: 48px 40px 74px; }
    img { width: 280px; border-radius: 10px; box-shadow: 0 18px 40px -18px rgba(22, 24, 29, .45), 0 2px 6px rgba(22, 24, 29, .12); }
    img:nth-child(2), img:nth-child(4) { transform: translateY(26px); }
  </style><div class="row">${shots.map((s) => `<img src="data:image/png;base64,${s}">`).join('')}</div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.row').screenshot({ path: path.join(docs, 'showcase.png') });

  await page.setViewportSize({ width: 900, height: 200 });
  await page.setContent(`<style>${inter}
    body { margin: 0; }
    .logo { display: inline-flex; align-items: center; gap: 22px; padding: 24px 28px; font-family: Inter, sans-serif; }
    .mark { position: relative; width: 104px; height: 104px; border-radius: 26px; background: #1b64be; }
    .bar { position: absolute; bottom: 24px; width: 14px; border-radius: 3px 3px 0 0; background: #fff; }
    .tick { position: absolute; right: 14px; top: 14px; width: 30px; height: 30px; border-radius: 50%; background: #f2a600; }
    .tick svg { width: 30px; height: 30px; display: block; }
    .word { font-size: 76px; font-weight: 800; letter-spacing: -.045em; color: #16181d; }
    .word span { color: #1b64be; }
  </style>
  <div class="logo"><div class="mark">
    <i class="bar" style="left:22px;height:30px"></i><i class="bar" style="left:44px;height:48px"></i><i class="bar" style="left:66px;height:22px;opacity:.55"></i>
    <i class="tick"><svg viewBox="0 0 24 24" fill="none" stroke="#16181d" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M6 12.5l4 4 8-9"/></svg></i>
  </div>
  <div class="word">fact<span>frame</span></div></div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.locator('.logo').screenshot({ path: path.join(docs, 'logo.png'), omitBackground: true });
  // The live preview, on a copy of the example with a hand-typed figure for the linter to flag.
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'factframe-preview-shot-')), 'my-carousel');
  await mkdir(dir);
  const source = path.join(ROOT, 'examples', 'hybrid-work-survey');
  const spec = JSON.parse(await readFile(path.join(source, 'infographic.json'), 'utf8'));
  delete spec.$schema;
  spec.slides[1].blocks[0].title = 'More than half of respondents, 54%, now work hybrid';
  for (const src of Object.values(spec.sources)) src.file = path.join(source, src.file);
  await writeFile(path.join(dir, 'infographic.json'), JSON.stringify(spec, null, 2));
  const preview = await startPreview(path.join(dir, 'infographic.json'), { port: 0 });
  try {
    const tab = await browser.newPage({ viewport: { width: 1400, height: 860 }, deviceScaleFactor: 1 });
    await tab.goto(preview.url);
    const slides = tab.frameLocator('#page');
    await slides.locator('.ff-slide[data-slide="2"]').evaluate((el) => el.scrollIntoView({ block: 'start' }));
    await slides.locator('.ff-slide[data-slide="2"] .ff-block[data-block="2"]').click();
    await tab.waitForSelector('.block-head .type');
    await tab.waitForSelector('#pill.warn');
    await tab.waitForTimeout(500);
    await tab.screenshot({ path: path.join(docs, 'studio.png') });
    await tab.close();
  } finally {
    await preview.close();
  }
  process.stdout.write('docs/showcase.png\ndocs/logo.png\ndocs/studio.png\n');
} finally {
  await browser.close();
}
