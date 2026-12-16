import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { startPreview } from '../src/preview.js';

const spec = (title) => JSON.stringify({
  format: 'square',
  sources: { t: { title: 'Test', file: 'data.csv' } },
  facts: { a: { source: 't', cell: 'B2', unit: '%' } },
  slides: [{ blocks: [{ type: 'title', title }, { type: 'big-number', fact: 'a', label: 'test' }] }],
});

/** Resolves on the first "change" event of the preview's event stream. */
function nextChange(url) {
  const controller = new AbortController();
  const done = (async () => {
    const res = await fetch(`${url}events`, { signal: controller.signal });
    const reader = res.body.getReader();
    let text = '';
    for (;;) {
      const { value, done: end } = await reader.read();
      if (end) throw new Error('event stream closed');
      text += new TextDecoder().decode(value);
      if (text.includes('event: change')) return true;
    }
  })();
  return { done, stop: () => controller.abort() };
}

test('preview serves the slides with their findings and announces every change', async (t) => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'factframe-preview-'));
  const file = path.join(dir, 'infographic.json');
  await writeFile(file, spec('First title'));
  await writeFile(path.join(dir, 'data.csv'), 'k,v\na,54\n');
  const preview = await startPreview(file, { port: 0 });
  t.after(() => preview.close());
  assert.match(preview.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);

  const shell = await (await fetch(preview.url)).text();
  assert.match(shell, /<iframe id="page"/);
  assert.match(shell, /<script type="module" src="\/studio\/app\.js">/);
  assert.equal((await fetch(`${preview.url}studio/app.js`)).status, 200);

  const page = await (await fetch(`${preview.url}page?format=story`)).text();
  assert.match(page, /First title/);
  assert.match(page, /width:1080px;height:1920px/, 'format chosen in the preview');
  assert.match(page, /type: 'ff-issues'/, 'the page reports its findings to the preview');

  // Saving the spec, or one of its data files, announces a change.
  let change = nextChange(preview.url);
  await new Promise((r) => setTimeout(r, 200));
  await writeFile(file, spec('Second title with 12% typed by hand'));
  assert.equal(await change.done, true);
  change.stop();
  const updated = await (await fetch(`${preview.url}page`)).text();
  assert.match(updated, /Second title/);
  assert.match(updated, /"code":"hard-number"/);

  change = nextChange(preview.url);
  await new Promise((r) => setTimeout(r, 200));
  await writeFile(path.join(dir, 'data.csv'), 'k,v\na,61\n');
  assert.equal(await change.done, true);
  change.stop();

  // A spec that does not parse is shown as an error, not a crash.
  await writeFile(file, '{ "slides": [');
  const broken = await (await fetch(`${preview.url}page`)).text();
  assert.match(broken, /The spec cannot be read/);
});
