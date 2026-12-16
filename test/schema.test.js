import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import Ajv from 'ajv';
import { specSchema } from '../src/schema.js';

const ROOT = path.join(import.meta.dirname, '..');
const SPECS = [
  'examples/hybrid-work-survey', 'examples/catalog', 'examples/typography-specimen',
  'templates/carousel', 'templates/post', 'templates/report',
].map((dir) => path.join(ROOT, dir, 'infographic.json'));

const validator = () => new Ajv({ allErrors: true, strict: false }).compile(specSchema());

test('the published schema is up to date (run "npm run schema" after changing blocks)', async () => {
  const published = JSON.parse(await readFile(path.join(ROOT, 'schema', 'spec.schema.json'), 'utf8'));
  assert.deepEqual(published, JSON.parse(JSON.stringify(specSchema())));
});

test('every example and template matches the schema', async () => {
  const validate = validator();
  for (const file of SPECS) {
    const ok = validate(JSON.parse(await readFile(file, 'utf8')));
    assert.ok(ok, `${path.relative(ROOT, file)}: ${JSON.stringify(validate.errors?.slice(0, 3))}`);
  }
});

test('the schema catches what an editor should underline', () => {
  const validate = validator();
  const spec = (block) => ({ slides: [{ blocks: [block] }] });
  assert.equal(validate(spec({ type: 'title', title: 'OK', size: 'xl' })), true);
  assert.equal(validate(spec({ type: 'bar_chart', series: {} })), false, 'unknown block type');
  assert.equal(validate(spec({ type: 'title', title: 'T', size: 'huge' })), false, 'value outside the enum');
  assert.equal(validate(spec({ type: 'title', title: 'T', colour: 'red' })), false, 'unknown property');
  assert.equal(validate(spec({ type: 'big-number' })), false, 'missing required property');
  assert.equal(validate({ format: 'poster', slides: [{ blocks: [{ type: 'title', title: 'T' }] }] }), false, 'unknown format');
  assert.equal(validate(spec({ type: 'big-number', fact: 'a', icon: 'alert-triangle' })), true, 'old icon names are accepted');
});
