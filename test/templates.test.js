// Team and personal templates (factframe template save|remove) and brand kits (factframe brand).
// All data here is the fictional example data shipped with the built-in templates.
import assert from 'node:assert/strict';
import { copyFile, mkdir, mkdtemp, readFile, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { brandFromAccent, contrast, normalizeHex } from '../src/brand-kit.js';
import { compile } from '../src/compile.js';
import { initProject, listTemplates, removeTemplate, saveTemplate } from '../src/init.js';
import { run } from '../src/pipeline.js';

const NO_BROWSER = Boolean(process.env.FACTFRAME_SKIP_BROWSER);
const ROOT = path.join(import.meta.dirname, '..');
const exists = (file) => stat(file).then(() => true, () => false);

// Each test file runs in its own process: point the project and personal template folders at
// empty temporary folders so the user's own templates never leak into the results.
const sandbox = await mkdtemp(path.join(os.tmpdir(), 'factframe-templates-'));
const project = path.join(sandbox, 'project');
const home = path.join(sandbox, 'home');
await mkdir(project, { recursive: true });
process.env.FACTFRAME_HOME = home;
process.chdir(project);

/** A finished-looking project: a built-in template with a brand kit and its logo. */
async function makeSpec(folder, template = 'post') {
  const dir = path.join(project, folder);
  await initProject(dir, { template, title: 'Monthly key figure' });
  const { brand } = await brandFromAccent({ accent: '#1B64BE', name: 'Fictional Co', typography: 'corporate', logo: 'logo.png' });
  await mkdir(path.join(dir, 'kit'), { recursive: true });
  await writeFile(path.join(dir, 'kit', 'brand.json'), JSON.stringify(brand));
  await copyFile(path.join(ROOT, 'docs', 'logo.png'), path.join(dir, 'kit', 'logo.png'));
  const file = path.join(dir, 'infographic.json');
  const spec = JSON.parse(await readFile(file, 'utf8'));
  spec.brand = 'kit/brand.json';
  delete spec.typography;
  for (const src of Object.values(spec.sources)) delete src.document;
  await writeFile(file, JSON.stringify(spec, null, 2));
  return file;
}

test('a saved project template carries its data and brand kit, and marks its sources as examples', async () => {
  const file = await makeSpec('monthly');
  const saved = await saveTemplate(file, 'team-post', { description: 'Our monthly key-figure post.' });
  assert.equal(saved.origin, 'project');
  assert.equal(saved.dir, path.join(project, '.factframe', 'templates', 'team-post'));
  assert.deepEqual(saved.files.map((f) => path.relative(saved.dir, f).replace(/\\/g, '/')).sort(),
    ['brand/brand.json', 'brand/logo.png', 'data/key-figure.csv', 'infographic.json']);

  const spec = JSON.parse(await readFile(path.join(saved.dir, 'infographic.json'), 'utf8'));
  assert.equal(spec.brand, 'brand/brand.json');
  assert.equal(spec.description, 'Our monthly key-figure post.');
  assert.equal(spec.$schema, undefined);
  for (const src of Object.values(spec.sources)) {
    assert.match(src.file, /^data\//);
    assert.match(src.document, /shipped with the factframe template "team-post"/);
  }
  const brand = JSON.parse(await readFile(path.join(saved.dir, 'brand', 'brand.json'), 'utf8'));
  assert.equal(brand.logo, 'logo.png');

  const listed = await listTemplates();
  assert.equal(listed[0].name, 'team-post');
  assert.equal(listed[0].origin, 'project');
  assert.equal(listed[0].description, 'Our monthly key-figure post.');
  assert.ok(listed.some((t) => t.name === 'carousel' && t.origin === 'built-in'));

  await assert.rejects(saveTemplate(file, 'team-post'), /already exists/);
  await saveTemplate(file, 'team-post', { force: true, description: 'Replaced.' });
  assert.equal((await listTemplates()).find((t) => t.name === 'team-post').description, 'Replaced.');
  await assert.rejects(saveTemplate(file, 'Team Post'), /lowercase letters, digits and dashes/);
});

test('a new project started from a saved template compiles and asks for real data', async () => {
  const file = await makeSpec('weekly');
  await saveTemplate(file, 'weekly-post');
  const dir = path.join(project, 'from-template');
  const files = await initProject(dir, { template: 'weekly-post', title: 'Week 12' });
  assert.ok(files.some((f) => f.endsWith(path.join('brand', 'logo.png'))));
  const spec = JSON.parse(await readFile(path.join(dir, 'infographic.json'), 'utf8'));
  assert.equal(spec.title, 'Week 12');
  assert.equal(spec.$schema, './factframe.schema.json');

  const { issues } = await compile(path.join(dir, 'infographic.json'));
  assert.deepEqual(issues.list.filter((i) => i.level === 'error'), []);
  assert.ok(issues.list.some((i) => i.code === 'template-data'), 'the example data should be flagged');
});

test('keepSources leaves the sources as they are', async () => {
  const file = await makeSpec('recurring');
  const saved = await saveTemplate(file, 'recurring-report', { keepSources: true });
  const spec = JSON.parse(await readFile(path.join(saved.dir, 'infographic.json'), 'utf8'));
  for (const src of Object.values(spec.sources)) assert.equal(src.document, undefined);
});

test('personal templates live in FACTFRAME_HOME, and a project template of the same name wins', async () => {
  const file = await makeSpec('shared');
  const personal = await saveTemplate(file, 'shared-post', { global: true, description: 'Personal.' });
  assert.equal(personal.origin, 'personal');
  assert.equal(personal.dir, path.join(home, 'templates', 'shared-post'));
  assert.equal((await listTemplates()).find((t) => t.name === 'shared-post').origin, 'personal');

  await saveTemplate(file, 'shared-post', { description: 'Project.' });
  const matches = (await listTemplates()).filter((t) => t.name === 'shared-post');
  assert.equal(matches.length, 1);
  assert.equal(matches[0].origin, 'project');

  await removeTemplate('shared-post');
  assert.equal((await listTemplates()).find((t) => t.name === 'shared-post').origin, 'personal');
  await removeTemplate('shared-post', { global: true });
  assert.equal(await exists(personal.dir), false);
  await assert.rejects(removeTemplate('shared-post'), /No project template named "shared-post"/);
  await assert.rejects(removeTemplate('carousel'), /No project template/);
  await assert.rejects(removeTemplate('../carousel'), /No template named/);
});

test('hex colors are normalized and contrast follows WCAG', () => {
  assert.equal(normalizeHex('1b64be'), '#1B64BE');
  assert.equal(normalizeHex(' #abc '), '#AABBCC');
  assert.throws(() => normalizeHex('blue'), /not a hex color/);
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  assert.equal(contrast('#1B64BE', '#1B64BE'), 1);
});

test('a brand kit from a dark accent passes every contrast check', async () => {
  const { brand, checks } = await brandFromAccent({ accent: '#1b64be', name: 'Fictional Co', typography: 'corporate', logo: 'logo.png' });
  assert.equal(brand.name, 'Fictional Co');
  assert.equal(brand.typography, 'corporate');
  assert.equal(brand.logo, 'logo.png');
  assert.equal(brand.colors.accent, '#1B64BE');
  assert.equal(brand.colors.onAccent, '#FFFFFF');
  assert.equal(brand.colors.series[0], '#1B64BE');
  assert.ok(brand.colors.series.length <= 8);
  assert.deepEqual(checks.filter((c) => !c.ok), []);
});

test('a light accent gets dark text on it, and its failing checks say how to fix them', async () => {
  const { brand, checks } = await brandFromAccent({ accent: '#FFD400' });
  assert.notEqual(brand.colors.onAccent, '#FFFFFF');
  assert.ok(contrast(brand.colors.onAccent, '#FFD400') >= 4.5);
  const figures = checks.find((c) => c.what.startsWith('Accent figures'));
  assert.equal(figures.ok, false);
  assert.equal(figures.level, 'error');
  assert.match(figures.fix, /^use #[0-9A-F]{6} or darker$/);
  const darker = figures.fix.match(/#[0-9A-F]{6}/)[0];
  assert.ok(contrast(darker, '#FFFFFF') >= 3);
  await assert.rejects(brandFromAccent({ accent: '#FFD400', typography: 'comic' }), /Unknown typography/);
});

test('when muted text on the accent would be too faint, the kit uses the text color', async () => {
  const { brand, checks } = await brandFromAccent({ accent: '#E4572E' });
  assert.deepEqual(brand.accentTone, { muted: brand.colors.onAccent });
  assert.ok(checks.find((c) => c.what.startsWith('Small text on accent')).ok);
});

test('slides drawn with a generated brand kit pass the browser contrast checks', { skip: NO_BROWSER }, async () => {
  // The carousel template has an accent cover and a dark closing slide.
  const file = await makeSpec('contrast', 'carousel');
  const dir = path.dirname(file);
  const { brand } = await brandFromAccent({ accent: '#E4572E' });
  await writeFile(path.join(dir, 'kit', 'brand.json'), JSON.stringify(brand));
  const result = await run(file, { mode: 'lint' });
  assert.deepEqual(result.issues.filter((i) => i.code === 'contrast'), []);
});
