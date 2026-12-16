import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import JSZip from 'jszip';
import { launchBrowser } from '../src/browser.js';
import { run } from '../src/pipeline.js';

const NO_BROWSER = Boolean(process.env.FACTFRAME_SKIP_BROWSER);

// Two slides covering every kind of drawing: rings, gradients, arcs, polylines, borders, bullets, a timeline.
const spec = {
  title: 'Export test',
  format: 'linkedin-portrait',
  typography: 'editorial',
  sources: {
    t: {
      title: 'Test data',
      document: 'Test data set',
      data: [['k', 'a', 'b'], ['2020', 54.5, 30], ['2021', 31, 40], ['2022', 14.5, 45], ['2023', 20, 52]],
    },
  },
  facts: { share: { source: 't', cell: 'B2', unit: '%', decimals: 1 } },
  slides: [
    {
      blocks: [
        { type: 'title', size: 'm', kicker: 'Kicker', title: 'A title long enough to break over **two lines** here' },
        { type: 'pictogram', fact: 'share', label: 'of the test population' },
        { type: 'donut', series: { source: 't', labels: 'A2:A4', values: 'B2:B4', unit: '%', decimals: 1 } },
      ],
    },
    {
      blocks: [
        { type: 'line-chart', title: 'Test, %', series: { source: 't', labels: 'A2:A5', values: 'C2:C5', unit: '%' }, show: 'all', area: true },
        { type: 'text', size: 's', items: ['First **point**', { icon: 'users', text: 'Second point' }] },
        { type: 'timeline', items: [{ date: '2020', title: 'Start' }, { date: '2023', title: 'Now' }] },
      ],
    },
  ],
};

test('editable exports: SVG matches the PNG, PowerPoint has native shapes and text', { skip: NO_BROWSER }, async () => {
  const out = await mkdtemp(path.join(os.tmpdir(), 'factframe-export-'));
  const result = await run({ spec }, { out, png: true, svg: true, pptx: true, pdf: false, html: false, name: 'deck' });
  assert.equal(result.ok, true, JSON.stringify(result.issues));
  const names = result.files.map((f) => path.basename(f)).sort();
  for (const name of ['deck-01.png', 'deck-01.svg', 'deck-02.png', 'deck-02.svg', 'deck.pptx']) assert.ok(names.includes(name), name);

  // SVG: well-formed, text kept as text, and drawn like the PNG.
  const svg = await readFile(path.join(out, 'deck-01.svg'), 'utf8');
  // (assert.ok, not assert.match: a failing match would print the whole file, fonts included)
  const title = /<g class="ff-title">(.*?)<\/g>/.exec(svg)?.[1] ?? '';
  assert.ok(/font-family="'Fraunces'/.test(title), 'title set in Fraunces');
  assert.equal((title.match(/<text /g) ?? []).length, 2, 'one <text> per line of the title');
  assert.ok(/fill="#1B64BE"[^>]*>two lines<\/tspan>/.test(title), 'emphasis kept as a colored run');
  assert.ok(/<linearGradient id="ff-split-1"/.test(svg), 'partly filled dot drawn with a gradient');
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    for (const n of ['01', '02']) {
      const png = (await readFile(path.join(out, `deck-${n}.png`))).toString('base64');
      const vector = (await readFile(path.join(out, `deck-${n}.svg`))).toString('base64');
      const { parsed, share } = await page.evaluate(async ({ png, vector }) => {
        const doc = new DOMParser().parseFromString(atob(vector), 'image/svg+xml');
        const load = (src) => new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = src; });
        const a = await load(`data:image/png;base64,${png}`);
        const s = await load(`data:image/svg+xml;base64,${vector}`);
        const pixels = (img) => {
          const c = new OffscreenCanvas(a.naturalWidth, a.naturalHeight);
          const g = c.getContext('2d');
          g.drawImage(img, 0, 0, c.width, c.height);
          return g.getImageData(0, 0, c.width, c.height).data;
        };
        const [da, ds] = [pixels(a), pixels(s)];
        let diff = 0;
        for (let i = 0; i < da.length; i += 4) {
          if (Math.abs(da[i] - ds[i]) + Math.abs(da[i + 1] - ds[i + 1]) + Math.abs(da[i + 2] - ds[i + 2]) > 60) diff += 1;
        }
        return { parsed: !doc.querySelector('parsererror'), share: diff / (da.length / 4) };
      }, { png, vector });
      assert.ok(parsed, `deck-${n}.svg is not well-formed`);
      assert.ok(share < 0.03, `deck-${n}.svg differs from the PNG on ${(share * 100).toFixed(1)}% of pixels`);
    }
  } finally {
    await browser.close();
  }

  // PowerPoint: one slide per slide, native shapes, editable text with the browser's line breaks.
  const zip = await JSZip.loadAsync(await readFile(path.join(out, 'deck.pptx')));
  const slides = Object.keys(zip.files).filter((f) => /^ppt\/slides\/slide\d+\.xml$/.test(f));
  assert.equal(slides.length, 2);
  const s1 = await zip.file('ppt/slides/slide1.xml').async('string');
  const s2 = await zip.file('ppt/slides/slide2.xml').async('string');
  assert.match(s1, /<a:t>A title long enough to<\/a:t><\/a:r><a:br\/>/);
  assert.match(s1, /<a:t>two lines<\/a:t>/);
  assert.match(s1, /typeface="Fraunces"/);
  assert.match(s1, /prst="blockArc"/);
  assert.match(s1, /prst="chord"/);
  assert.match(s1, /<a:t>54.5%<\/a:t>/);
  for (const xml of [s1, s2]) {
    for (const [paragraph] of xml.matchAll(/<a:p>[\s\S]*?<\/a:p>/g)) {
      assert.ok((paragraph.match(/<a:pPr[ >/]/g) ?? []).length <= 1, 'one <a:pPr> per paragraph, first');
      assert.ok(!/<a:pPr/.test(paragraph) || paragraph.startsWith('<a:p><a:pPr'), 'paragraph properties come first');
    }
  }
  assert.match(s2, /<a:custGeom>/);
  // Icons: vector shapes with curves, named after the icon, with round line ends.
  assert.match(s2, /name="icon users"/);
  assert.match(s2, /<a:cubicBezTo>/);
  assert.match(s2, /cap="rnd"/);
  assert.ok(!s2.includes('\u2060'), 'no marker left in shape names');
  assert.match(s2, /<a:t>First <\/a:t>.*<a:t>point<\/a:t>/s);
});
