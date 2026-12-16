import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { compile } from '../src/compile.js';
import { initProject, listTemplates, templateSpec } from '../src/init.js';

const builtIn = async () => (await listTemplates()).filter((t) => t.origin === 'built-in');

test('templates are listed with their format', async () => {
  const templates = await builtIn();
  assert.deepEqual(templates.map((t) => t.name), ['carousel', 'post', 'report']);
  for (const t of templates) assert.ok(t.format && t.description && t.slides > 0, t.name);
});

test('every template compiles without errors, and warns that its data is an example', async () => {
  for (const { name } of await builtIn()) {
    const { issues } = await compile(path.join(import.meta.dirname, '..', 'templates', name, 'infographic.json'));
    const errors = issues.list.filter((i) => i.level === 'error');
    assert.deepEqual(errors, [], name);
    assert.ok(issues.list.some((i) => i.code === 'template-data'), `${name} should flag its example data`);
  }
});

test('init copies a template and never overwrites files by default', async () => {
  const dir = path.join(await mkdtemp(path.join(os.tmpdir(), 'factframe-init-')), 'my-post');
  const files = await initProject(dir, { template: 'post', title: 'My post', format: 'story', typography: 'impact' });
  assert.deepEqual(files.map((f) => path.relative(dir, f)).sort(), [path.join('data', 'key-figure.csv'), 'factframe.schema.json', 'infographic.json']);
  const spec = JSON.parse(await readFile(path.join(dir, 'infographic.json'), 'utf8'));
  assert.equal(spec.title, 'My post');
  assert.equal(spec.format, 'story');
  assert.equal(spec.typography, 'impact');
  assert.equal(spec.$schema, './factframe.schema.json');

  await writeFile(path.join(dir, 'infographic.json'), '{"title": "kept"}');
  await assert.rejects(initProject(dir, { template: 'post' }), /already contains/);
  assert.equal(JSON.parse(await readFile(path.join(dir, 'infographic.json'), 'utf8')).title, 'kept');
  await initProject(dir, { template: 'post', force: true });
  assert.equal(JSON.parse(await readFile(path.join(dir, 'infographic.json'), 'utf8')).title, 'My key figure');

  await assert.rejects(initProject(dir, { template: 'nope' }), /Unknown template/);
  await assert.rejects(initProject(`${dir}-2`, { template: 'post', format: 'poster' }), /Unknown format/);
});

test('templateSpec embeds the data so the spec stands alone', async () => {
  const spec = await templateSpec('carousel', { title: 'Inline' });
  assert.equal(spec.title, 'Inline');
  for (const src of Object.values(spec.sources)) {
    assert.equal(src.file, undefined);
    assert.ok(Array.isArray(src.data) && src.data.length > 1);
  }
  const { issues } = await compile({ spec });
  assert.deepEqual(issues.list.filter((i) => i.level === 'error'), []);
});
