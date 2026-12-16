// The table and ranking blocks, and how the source notes trace values used only in calculations.
// All data here is fictional.
import assert from 'node:assert/strict';
import test from 'node:test';
import { compile } from '../src/compile.js';
import { run, sourcesNote } from '../src/pipeline.js';

const NO_BROWSER = Boolean(process.env.FACTFRAME_SKIP_BROWSER);

const SOURCES = {
  views: {
    title: 'Fictional survey, views by group',
    document: 'Fictional data written for the tests',
    data: [['statement', 'employees', 'managers'], ['Productivity is up', 61, 43], ['Better balance', 72, 58], ['Feeling isolated', 27, 34]],
  },
  benefits: {
    title: 'Fictional survey, valued benefits',
    document: 'Fictional data written for the tests',
    data: [['benefit', '2026', '2025'], ['Flexible hours', 68, 61], ['Remote days', 64, 66], ['Meals', 41, 44], ['Training', 41, 29], ['Wellbeing', 24, null]],
  },
};

const spec = (blocks, extra = {}) => ({ title: 'Tables', sources: SOURCES, ...extra, slides: [{ blocks }] });
const codes = (issues) => issues.list.map((i) => i.code);
const cellOf = (provenance) => String(provenance).split('› ').pop();
const text = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

test('a table reads every cell from its source, in row order or sorted', async () => {
  const { html, issues, factsUsed } = await compile({ spec: spec([{
    type: 'table', source: 'views', labels: 'A2:A4', header: 'Statement', bars: 'Managers', sort: 'desc',
    columns: [{ label: 'Employees', values: 'B2:B4', unit: '%' }, { label: 'Managers', values: 'C2:C4', unit: '%' }],
    highlight: 'Feeling isolated',
  }]) });
  assert.deepEqual(issues.list.filter((i) => i.level !== 'info'), []);
  assert.equal(factsUsed.length, 6);
  assert.ok(factsUsed.every((f) => f.slides[0] === 1 && /^[BC][2-4]$/.test(cellOf(f.provenance))));
  // Sorted by the bars column: managers 58, 43, 34.
  const body = text(html.slice(html.indexOf('class="ff-table"')));
  assert.ok(body.indexOf('Better balance') < body.indexOf('Productivity is up'));
  assert.ok(body.indexOf('Productivity is up') < body.indexOf('Feeling isolated'));
  assert.equal((html.match(/class="ff-bar"/g) ?? []).length, 3);
  assert.equal((html.match(/class="ff-tr is-hi"/g) ?? []).length, 1);
  assert.match(html, /ff-footer-sources">.*Fictional survey, views by group/);
});

test('table columns can list facts, with null for a missing cell', async () => {
  const { html, issues } = await compile({ spec: spec([{
    type: 'table', labels: ['North', 'South'], columns: [{ label: 'Share', facts: ['north', null] }],
  }], { facts: { north: { source: 'views', cell: 'B2', unit: '%' } } }) });
  assert.deepEqual(issues.list.filter((i) => i.level === 'error'), []);
  assert.match(html, /ff-td-empty/);
});

test('table mistakes are reported with their fix', async () => {
  const check = async (block) => codes((await compile({ spec: spec([{ type: 'table', source: 'views', labels: 'A2:A4', ...block }]) })).issues);
  assert.ok((await check({ columns: [] })).includes('missing-prop'));
  assert.ok((await check({ columns: [{ label: 'X' }] })).includes('missing-prop'));
  assert.ok((await check({ columns: [{ label: 'X', values: 'B2:B4', colour: 'red' }] })).includes('unknown-prop'));
  assert.ok((await check({ columns: [{ label: 'X', facts: ['a'] }] })).includes('invalid-prop'));
  assert.ok((await check({ columns: [{ label: 'X', values: 'B2:B3' }] })).includes('invalid-series'));
  assert.ok((await check({ columns: [{ label: 'X', values: 'B2:B4' }], bars: 'Y' })).includes('invalid-prop'));
  assert.ok((await check({ columns: [{ label: 'X', values: 'B2:B4' }], highlight: 'Nope' })).includes('unknown-highlight'));
  const many = Array.from({ length: 5 }, (_, i) => ({ label: `C${i}`, values: 'B2:B4' }));
  assert.ok((await check({ columns: many })).includes('too-many-columns'));
  const { issues } = await compile({ spec: spec([{ type: 'table', labels: 'A2:A4', columns: [{ label: 'X', values: 'B2:B4' }] }]) });
  assert.ok(issues.list.some((i) => i.code === 'missing-prop' && /no "source"/.test(i.message)));
});

test('a ranking orders the items, shares ranks between ties and shows the places gained or lost', async () => {
  const { html, issues } = await compile({ spec: spec([{
    type: 'ranking', series: { source: 'benefits', labels: 'A2:A5', values: 'B2:B5', unit: '%' }, previous: { values: 'C2:C5' },
  }]) });
  assert.deepEqual(issues.list.filter((i) => i.level !== 'info'), []);
  const ranks = [...html.matchAll(/ff-rank-no">(\d+)</g)].map((m) => Number(m[1]));
  assert.deepEqual(ranks, [1, 2, 3, 3]);
  // 2025 ranks: Remote 1, Flexible 2, Meals 3, Training 4.
  const moves = [...html.matchAll(/ff-rank-move (is-\w+)/g)].map((m) => m[1]);
  assert.deepEqual(moves, ['is-up', 'is-down', 'is-same', 'is-up']);
  assert.match(html, /ff-rank-row is-hi"><div class="ff-rank-no">1</);
});

test('order "asc" ranks the lowest value first, and items missing before are new', async () => {
  const { html, issues } = await compile({ spec: spec([{
    type: 'ranking', order: 'asc', bars: false, newLabel: 'nouveau',
    series: { source: 'benefits', labels: 'A2:A6', values: 'B2:B6', unit: '%' }, previous: { labels: 'A2:A5', values: 'C2:C5' },
  }]) });
  assert.deepEqual(issues.list.filter((i) => i.level === 'error'), []);
  const first = text(html.slice(html.indexOf('class="ff-ranking'))).replace(/^[^>]*>/, '').trim();
  assert.match(first, /^1 Wellbeing 24%/);
  assert.match(html, /is-new[^>]*>nouveau</);
  assert.doesNotMatch(html, /class="ff-rank-track"/);
});

test('ranking mistakes are reported', async () => {
  const check = async (block) => codes((await compile({ spec: spec([{ type: 'ranking', ...block }]) })).issues);
  const items = { items: [{ label: 'A', fact: { source: 'views', cell: 'B2' } }, { label: 'B', fact: { source: 'views', cell: 'B3' } }] };
  assert.ok((await check({ ...items, previous: { source: 'views', values: 'C2:C3' } })).includes('missing-prop'));
  assert.ok((await check({ series: { source: 'benefits', labels: 'A2:A5', values: 'B2:B5', unit: '%' }, previous: { values: 'C2:C5', unit: 'points' } })).includes('mixed-units'));
  assert.ok((await check({ series: { source: 'benefits', labels: 'A2:A5', values: 'B2:B5' }, highlight: 'Gym' })).includes('unknown-highlight'));
});

test('values that are only used to compute what is shown are traced apart in the source notes', async () => {
  const compiled = await compile({ spec: spec([
    { type: 'ranking', top: 2, series: { source: 'benefits', labels: 'A2:A5', values: 'B2:B5', unit: '%' }, previous: { values: 'C2:C5' } },
    { type: 'callout', text: 'Employees are {{gap}} more positive.' },
  ], { facts: { employees: { source: 'views', cell: 'B2' }, managers: { source: 'views', cell: 'C2' }, gap: { formula: 'employees - managers', unit: 'points' } } }) });
  const shown = compiled.factsUsed.filter((f) => f.sourceIds.includes('benefits')).map((f) => cellOf(f.provenance));
  assert.deepEqual(shown.sort(), ['B2', 'B3']);
  const inputs = compiled.factsInputs.map((f) => cellOf(f.provenance)).sort();
  assert.deepEqual(inputs, ['B2', 'B4', 'B5', 'C2', 'C2', 'C3', 'C4', 'C5']);
  assert.ok(!compiled.issues.list.some((i) => i.code === 'unused-fact'), 'formula inputs count as used');
  const note = sourcesNote(compiled);
  assert.match(note, /## Values used in calculations/);
  assert.match(note, /\| 1 \| 61 \| Fictional survey, views by group \| [^|]*B2 \|/);
});

test('tables and rankings fit the slide in a real browser', { skip: NO_BROWSER }, async () => {
  for (const format of ['linkedin-portrait', 'square', 'slide-16x9']) {
    const result = await run({ spec: spec([
      { type: 'title', size: 'm', title: 'Views by group' },
      { type: 'table', source: 'views', labels: 'A2:A4', header: 'Statement', bars: 'Employees',
        columns: [{ label: 'Employees', values: 'B2:B4', unit: '%' }, { label: 'Managers', values: 'C2:C4', unit: '%' }] },
    ]), baseDir: '.' }, { mode: 'lint', format });
    assert.deepEqual(result.issues.filter((i) => i.level !== 'info'), [], format);
    const ranking = await run({ spec: spec([
      { type: 'ranking', series: { source: 'benefits', labels: 'A2:A5', values: 'B2:B5', unit: '%' }, previous: { values: 'C2:C5' } },
    ]), baseDir: '.' }, { mode: 'lint', format });
    assert.deepEqual(ranking.issues.filter((i) => i.level !== 'info'), [], format);
  }
});
