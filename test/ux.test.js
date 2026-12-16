import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compile } from '../src/compile.js';
import { describeJsonError, locateJsonError } from '../src/json-error.js';
import { closest, didYouMean } from '../src/suggest.js';

const ROOT = path.join(import.meta.dirname, '..');

test('typos get a suggestion, unrelated words do not', () => {
  assert.equal(closest('hybird', ['hybrid', 'remote']), 'hybrid');
  assert.equal(closest('big_number', ['big-number', 'bar-chart']), 'big-number');
  assert.equal(closest('XL', ['xl', 'l', 'm']), 'xl');
  assert.equal(closest('pizza', ['title', 'text', 'callout']), null);
  assert.equal(didYouMean('editoral', ['editorial', 'modern']), 'Did you mean "editorial"? ');
  assert.equal(didYouMean('zzz', ['editorial']), '');
});

test('JSON mistakes are located and explained', () => {
  const at = (text) => {
    const found = locateJsonError(text);
    const where = describeJsonError(text);
    return { ...found, line: where.line, column: where.column };
  };
  assert.equal(locateJsonError('{ "a": [1, 2] }'), null);
  assert.match(at('{ "a": [1, 2,] }').reason, /comma before this \]/);
  assert.match(at('{ "a": 1, }').reason, /comma before this \}/);
  assert.match(at('{\n  // note\n  "a": 1 }').reason, /comments/);
  assert.match(at("{ 'a': 1 }").reason, /double quotes/);
  assert.match(at('{ a: 1 }').reason, /Property names need double quotes/);
  const missing = at('{\n  "a": 1\n  "b": 2\n}');
  assert.match(missing.reason, /comma is missing between two properties/);
  assert.deepEqual([missing.line, missing.column], [3, 3]);
  assert.match(at('{ "a": [1, 2 }').reason, /expected a comma or a \]/);
  assert.match(at('{ "a": "text }').reason, /not closed/);
  assert.match(at('{ "a": .5 }').reason, /number is not valid/);
  assert.match(at('{ "a": 1,, "b": 2 }').reason, /Two commas in a row/);
});

test('a broken spec file says where the error is', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'factframe-json-'));
  const file = path.join(dir, 'spec.json');
  await writeFile(file, '{\n  "title": "T",\n  "slides": [\n    { "blocks": [ { "type": "title", "title": "T" }, ] }\n  ]\n}\n');
  await assert.rejects(compile(file), (err) => {
    assert.match(err.message, /spec\.json, line 4, column 52\): Remove the comma before this \]/);
    assert.match(err.message, /> 4 \|/);
    return true;
  });
  await assert.rejects(compile(path.join(dir, 'missing.json')), /No spec at .*factframe init/);
});

test('init asks its questions and accepts answers typed ahead', () => {
  const output = execFileSync(process.execPath, ['--input-type=module', '-e',
    "import { askInit } from './src/wizard.js'; console.log('ANSWERS ' + JSON.stringify(await askInit()));"],
  { cwd: ROOT, input: '2\nmy-post\nQ3 figure\nsquar\n\n6\nn\n', encoding: 'utf8' });
  assert.match(output, /"squar" is not in the list\. Did you mean "square"\?/);
  const answers = JSON.parse(output.split('ANSWERS ')[1]);
  assert.deepEqual(answers, { folder: 'my-post', template: 'post', title: 'Q3 figure', typography: 'startup', preview: false });
});

test('doctor checks Node.js, the browser, fonts, icons and a test render', { skip: Boolean(process.env.FACTFRAME_SKIP_BROWSER) }, async () => {
  const { diagnose } = await import('../src/doctor.js');
  const checks = await diagnose();
  assert.deepEqual(checks.map((c) => c.name), ['Node.js', 'Browser', 'Fonts', 'Icons', 'Test render']);
  assert.ok(checks.every((c) => c.ok), JSON.stringify(checks));
});
