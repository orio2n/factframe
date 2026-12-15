import assert from 'node:assert/strict';
import test from 'node:test';
import { launchBrowser } from '../src/browser.js';
import { compile } from '../src/compile.js';
import { bundledFontFaces, FONT_FAMILIES, resolveTypography, TYPOGRAPHY } from '../src/typography.js';

const spec = (extra = {}) => ({
  format: 'square',
  slides: [{ footer: false, blocks: [{ type: 'title', kicker: 'Kicker', title: 'Typography test' }] }],
  ...extra,
});

function resolve(...sources) {
  const errors = [];
  const t = resolveTypography(sources.map((s) => [s, { path: 'test' }]), { onError: (code) => errors.push(code) });
  return { t, errors };
}

test('every preset uses bundled fonts only', () => {
  for (const [name, preset] of Object.entries(TYPOGRAPHY)) {
    for (const role of ['heading', 'body', 'numbers', 'kicker', 'quote']) {
      if (preset[role]) assert.ok(FONT_FAMILIES[preset[role]], `${name}.${role}: ${preset[role]} is not bundled`);
    }
    assert.ok(preset.usage, `${name} has no usage note`);
  }
});

test('later typography sources win, and roles fall back sensibly', () => {
  const { t, errors } = resolve('corporate', { preset: 'editorial', numbers: 'Inter', numberWeight: 800 });
  assert.deepEqual(errors, []);
  assert.equal(t.preset, 'editorial');
  assert.equal(t.heading, 'Fraunces');
  assert.equal(t.numbers, 'Inter');
  assert.equal(t.numberWeight, 800);
  assert.equal(t.quote, 'Fraunces');
  assert.equal(t.kicker, 'Source Sans 3');
  assert.deepEqual(t.families.sort(), ['Fraunces', 'Inter', 'Source Sans 3']);
});

test('unknown presets and fonts are reported', () => {
  assert.deepEqual(resolve('baroque').errors, ['unknown-typography']);
  const { t, errors } = resolve({ heading: 'Comic Sans MS' });
  assert.deepEqual(errors, ['unknown-font']);
  assert.equal(t.heading, null);
  const custom = resolveTypography([[{ heading: 'Acme Sans' }, {}]], { customFamilies: ['Acme Sans'], onError: () => assert.fail('no error expected') });
  assert.equal(custom.heading, 'Acme Sans');
});

test('every bundled family embeds Latin woff2 faces', async () => {
  for (const family of Object.keys(FONT_FAMILIES)) {
    const css = await bundledFontFaces(family);
    assert.match(css, new RegExp(`font-family:'${family}'`), family);
    assert.match(css, /data:font\/woff2;base64,/, family);
    assert.ok(!/cyrillic|greek|vietnamese/i.test(css), `${family} embeds more than Latin`);
  }
});

test('compile applies the spec typography and the override', async () => {
  const fromSpec = await compile({ spec: spec({ typography: 'newsroom' }) });
  assert.equal(fromSpec.typography.preset, 'newsroom');
  assert.match(fromSpec.html, /--ff-font-heading:'Playfair Display'/);
  assert.match(fromSpec.html, /font-family:'Archivo'/);

  const overridden = await compile({ spec: spec({ typography: 'newsroom' }) }, { typography: 'tech' });
  assert.equal(overridden.typography.preset, 'tech');
  assert.match(overridden.html, /font-family:'JetBrains Mono'/);
  assert.doesNotMatch(overridden.html, /font-family:'Playfair Display'/);

  const wrong = await compile({ spec: spec({ typography: 'baroque' }) });
  assert.ok(wrong.issues.list.some((i) => i.code === 'unknown-typography' && i.level === 'error'));
});

test('the embedded fonts are the ones the browser draws with', { skip: Boolean(process.env.FACTFRAME_SKIP_BROWSER) }, async () => {
  const { html } = await compile({ spec: spec() }, { typography: 'editorial' });
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    await page.setContent(html);
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...new Set([...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/["']/g, '')))].sort();
    });
    assert.deepEqual(loaded, ['Fraunces', 'Source Sans 3']);
  } finally {
    await browser.close();
  }
});
