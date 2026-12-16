import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from '../src/compile.js';
import { iconName, iconNames, iconSvg, searchIcons } from '../src/icons.js';

test('the bundled icon set is complete, and old names still work', () => {
  assert.ok(iconNames().length > 2000);
  assert.equal(iconName('users'), 'users');
  assert.equal(iconName('home'), 'house');
  assert.equal(iconName('alert-triangle'), iconName('triangle-alert'));
  assert.equal(iconName('no-such-icon'), null);
  assert.match(iconSvg('home'), /^<svg class="ff-icon" viewBox="0 0 24 24"[^>]*data-icon="house">/);
});

test('icons are found by name, old name or theme', () => {
  assert.equal(searchIcons('home')[0].name, 'house');
  const money = searchIcons('money', 10).map((i) => i.name);
  assert.ok(money.includes('banknote') && money.includes('wallet'), money.join(', '));
  assert.deepEqual(searchIcons('2'), []);
});

test('blocks draw their icons, and an unknown icon is an error with close names', async () => {
  const spec = (icon) => ({
    sources: { t: { title: 'T', document: 'Test', data: [['k', 'v'], ['a', 54]] } },
    facts: { a: { source: 't', cell: 'B2', unit: '%' } },
    slides: [{ blocks: [
      { type: 'big-number', fact: 'a', label: 'test', icon },
      { type: 'text', items: [{ icon, text: 'With an icon' }, 'Without'] },
    ] }],
  });
  const ok = await compile({ spec: spec('users') });
  assert.deepEqual(ok.issues.list.filter((i) => i.level === 'error'), []);
  assert.equal((ok.html.match(/data-icon="users"/g) ?? []).length, 2);
  assert.match(ok.html, /<li class="has-icon">/);

  const bad = await compile({ spec: spec('user-groups') });
  const error = bad.issues.list.find((i) => i.code === 'unknown-icon');
  assert.ok(error, 'unknown-icon expected');
  assert.match(error.hint, /Close names: .*users/);
});
