import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { launchBrowser } from '../src/browser.js';
import { startPreview } from '../src/preview.js';
import { applyOps, SpecEditor } from '../src/studio/edit.js';

const NO_BROWSER = Boolean(process.env.FACTFRAME_SKIP_BROWSER);

const SPEC = {
  title: 'Studio test',
  format: 'square',
  sources: { t: { title: 'Test', document: 'Test data', data: [['k', 'v'], ['a', 54], ['b', 31]] } },
  facts: { a: { source: 't', cell: 'B2', unit: '%' } },
  slides: [
    { blocks: [{ type: 'title', title: 'First title' }, { type: 'big-number', fact: 'a', label: 'test' }] },
    { blocks: [{ type: 'title', title: 'Second slide' }] },
  ],
};

async function project() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'factframe-studio-'));
  const file = path.join(dir, 'infographic.json');
  await writeFile(file, JSON.stringify(SPEC, null, 2));
  return file;
}
const read = async (file) => JSON.parse(await readFile(file, 'utf8'));

test('edit operations: set, delete, insert, move, duplicate', () => {
  const spec = structuredClone(SPEC);
  applyOps(spec, [
    { op: 'set', path: ['slides', 0, 'blocks', 0, 'title'], value: 'New title' },
    { op: 'set', path: ['facts', 'b', 'source'], value: 't' },
    { op: 'insert', path: ['slides'], index: 1, value: { blocks: [{ type: 'text', text: 'Inserted' }] } },
    { op: 'move', path: ['slides'], from: 2, to: 0 },
    { op: 'duplicate', path: ['slides', 1, 'blocks'], index: 1 },
    { op: 'delete', path: ['slides', 1, 'blocks', 0] },
  ]);
  assert.equal(spec.slides[0].blocks[0].title, 'Second slide');
  assert.equal(spec.slides[2].blocks[0].text, 'Inserted');
  assert.deepEqual(spec.slides[1].blocks.map((b) => b.type), ['big-number', 'big-number']);
  assert.deepEqual(spec.facts.b, { source: 't' });
  assert.throws(() => applyOps(spec, [{ op: 'set', path: ['__proto__', 'x'], value: 1 }]), /Invalid key/);
  assert.throws(() => applyOps(spec, [{ op: 'move', path: ['slides'], from: 0, to: 9 }]), /out of the list/);
  assert.throws(() => applyOps(spec, [{ op: 'insert', path: ['title'], value: 1 }]), /not a list/);
  assert.throws(() => applyOps(spec, [{ op: 'rename' }]), /Unknown operation/);
});

test('the editor writes the file and undoes and redoes', async () => {
  const file = await project();
  const editor = new SpecEditor(file);
  await editor.apply([{ op: 'set', path: ['title'], value: 'Changed' }]);
  assert.equal((await read(file)).title, 'Changed');
  assert.deepEqual(editor.history, { undo: 1, redo: 0 });
  await editor.undo();
  assert.equal((await read(file)).title, 'Studio test');
  await editor.redo();
  assert.equal((await read(file)).title, 'Changed');
  await writeFile(file, '{ "title": "x", }');
  await assert.rejects(editor.apply([{ op: 'set', path: ['title'], value: 'y' }]), /JSON error at line 1, column 15/);
});

test('the studio server edits only with its token, from its own page', async (t) => {
  const file = await project();
  const studio = await startPreview(file, { port: 0 });
  t.after(() => studio.close());
  const post = (url, body, headers = {}) => fetch(new URL(url, studio.url), {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
  });
  const ops = { ops: [{ op: 'set', path: ['slides', 0, 'blocks', 0, 'title'], value: 'Edited in the studio' }] };

  assert.equal((await post('/api/ops', ops)).status, 403, 'no token');
  assert.equal((await post('/api/ops', ops, { 'x-factframe-token': studio.token, origin: 'https://evil.example' })).status, 403, 'other origin');
  assert.equal((await read(file)).slides[0].blocks[0].title, 'First title');

  const ok = await post('/api/ops', ops, { 'x-factframe-token': studio.token });
  assert.equal(ok.status, 200);
  assert.equal((await read(file)).slides[0].blocks[0].title, 'Edited in the studio');
  assert.equal((await post('/api/undo', {}, { 'x-factframe-token': studio.token })).status, 200);
  assert.equal((await read(file)).slides[0].blocks[0].title, 'First title');

  const state = await (await fetch(new URL('/api/state', studio.url))).json();
  assert.equal(state.spec.title, 'Studio test');
  assert.ok(state.schema.definitions.fact && state.blocks.length > 10);
  const table = await (await fetch(new URL('/api/table?source=t', studio.url))).json();
  assert.deepEqual(table.rows, [['k', 'v'], ['a', '54'], ['b', '31']]);
  const facts = await (await fetch(new URL('/api/facts', studio.url))).json();
  assert.deepEqual(facts.facts.map((f) => [f.id, f.display]), [['a', '54%']]);
  const page = await (await fetch(new URL('/page', studio.url))).text();
  assert.match(page, /<h1 class="ff-title ff-title--l" data-prop="title">/);
});

test('a text edited on the slide is saved to the spec', { skip: NO_BROWSER }, async (t) => {
  const file = await project();
  const studio = await startPreview(file, { port: 0 });
  const browser = await launchBrowser();
  t.after(async () => {
    await browser.close();
    await studio.close();
  });
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.goto(studio.url);
  const slides = page.frameLocator('#page');
  const title = slides.locator('.ff-slide[data-slide="1"] [data-prop="title"]');
  await title.waitFor();
  await title.click();
  await page.waitForSelector('.block-head .type');
  assert.equal(await page.locator('.block-head .type').textContent(), 'title');
  await title.dblclick();
  await slides.locator('[data-prop="title"][contenteditable]').waitFor();
  await page.keyboard.type('Typed on the slide');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.querySelector('#toast')?.textContent === 'Saved');
  assert.equal((await read(file)).slides[0].blocks[0].title, 'Typed on the slide');

  // The side panel edits the same spec: change the size of the title.
  await page.selectOption('.card select:has(option[value="xl"])', 'xl');
  await page.waitForFunction(() => !document.querySelector('#undo').disabled);
  await page.waitForTimeout(300);
  assert.equal((await read(file)).slides[0].blocks[0].size, 'xl');
});
