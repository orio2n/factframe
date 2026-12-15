import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from '../src/compile.js';
import { run } from '../src/pipeline.js';

const NO_BROWSER = Boolean(process.env.FACTFRAME_SKIP_BROWSER);

const trend = [
  ['year', 'a', 'b', 'c'],
  ['2019', 8, 84, 8],
  ['2020', 31, 52, 17],
  ['2021', 42, 41, 17],
  ['2022', 47, 37, 16],
  ['2024', 52, 33, 15],
];
const line = (name, col, extra = {}) => ({ name, series: { source: 't', labels: 'A2:A6', values: `${col}2:${col}6`, unit: '%', ...extra } });

const spec = (chart, format = 'linkedin-portrait') => ({
  format,
  sources: { t: { title: 'Trend', document: 'Test data', data: trend } },
  slides: [{ blocks: [{ type: 'title', size: 'm', title: 'Trend' }, { type: 'line-chart', title: 'Share, %', ...chart }] }],
});

const codes = (issues, level) => issues.list.filter((i) => !level || i.level === level).map((i) => i.code);

test('a line chart reads its points from the table and traces them', async () => {
  const { issues, html, factsUsed } = await compile({ spec: spec({ lines: [line('A', 'B'), line('B', 'C')], highlight: 'A' }) });
  assert.deepEqual(codes(issues), []);
  assert.equal(factsUsed.length, 10);
  assert.equal((html.match(/<polyline/g) ?? []).length, 2);
  assert.match(html, /ff-lc-line is-dim/);
  assert.match(html, /<span class="ff-lc-name">B<\/span>/);
});

test('years are spaced in proportion', async () => {
  const { html } = await compile({ spec: spec({ series: line('A', 'B').series }) });
  // 2019…2024 with 2023 missing: 2022 sits at 3/5 of the width, not 3/4.
  assert.match(html, /<span class="ff-lc-x" data-label style="left:60\.000%/);
});

test('line chart errors: periods that differ, a single point, an axis that cuts points', async () => {
  const other = { name: 'B', items: [{ label: '2019', fact: 'x' }, { label: '2020', fact: 'y' }] };
  const facts = { x: { source: 't', cell: 'C2', unit: '%' }, y: { source: 't', cell: 'C3', unit: '%' } };
  const mismatch = await compile({ spec: { ...spec({ lines: [line('A', 'B'), other] }), facts } });
  assert.ok(codes(mismatch.issues, 'error').includes('mismatched-series'));

  const single = await compile({ spec: { ...spec({ items: [{ label: '2019', fact: 'x' }] }), facts } });
  assert.ok(codes(single.issues, 'error').includes('too-few-items'));

  const cut = await compile({ spec: spec({ series: line('A', 'B').series, min: 20, max: 40 }) });
  assert.equal(codes(cut.issues, 'error').filter((c) => c === 'invalid-prop').length, 2);

  const truncated = await compile({ spec: spec({ series: line('A', 'C').series, min: 10 }) });
  assert.ok(codes(truncated.issues, 'warning').includes('truncated-axis'));
});

test('line charts fit every format without overflow or overlapping labels', { skip: NO_BROWSER }, async () => {
  for (const format of ['linkedin-portrait', 'square', 'story', 'slide-16x9', 'a4-portrait']) {
    const result = await run({ spec: spec({ lines: [line('Hybrid', 'B'), line('Fully on site', 'C'), line('Fully remote', 'D')] }, format) }, { mode: 'lint' });
    assert.deepEqual(result.issues, [], `${format}: ${result.issues.map((i) => i.message).join('; ')}`);
  }
});

test('the linter reports chart labels drawn over each other', { skip: NO_BROWSER }, async () => {
  const result = await run({ spec: spec({ lines: [line('A', 'D'), line('B', 'D')], show: 'all' }) }, { mode: 'lint' });
  assert.ok(result.issues.some((i) => i.code === 'label-overlap'), JSON.stringify(result.issues));
  // Line ends are pushed apart, so two identical lines still get readable names.
  const ends = await run({ spec: spec({ lines: [line('A', 'D'), line('B', 'D')] }) }, { mode: 'lint' });
  assert.deepEqual(ends.issues, []);
});
