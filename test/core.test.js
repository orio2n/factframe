import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { compile } from '../src/compile.js';
import { parseFormula } from '../src/facts.js';
import { run } from '../src/pipeline.js';
import { expandRange, parseCellRef, parseCsv, parseNumber } from '../src/sources.js';
import { findHardNumbers, formatValue } from '../src/text.js';

const NNBSP = ' ';
const NBSP = ' ';

async function tempSpec(spec, files = {}) {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'factframe-'));
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(dir, name), content);
  const file = path.join(dir, 'spec.json');
  await writeFile(file, JSON.stringify(spec));
  return file;
}

const codes = (issues, level) => issues.list.filter((i) => !level || i.level === level).map((i) => i.code);

test('parseNumber reads English and French notations', () => {
  assert.equal(parseNumber('1,234.5'), 1234.5);
  assert.equal(parseNumber('54%'), 54);
  assert.equal(parseNumber('-0.5'), -0.5);
  assert.equal(parseNumber('1 200'), 1200);
  assert.equal(parseNumber('3,2'), 3.2);
  assert.equal(parseNumber('1.234,5'), 1234.5);
  assert.equal(parseNumber('n/a'), null);
  assert.equal(parseNumber(''), null);
});

test('parseCsv detects the delimiter and handles quotes', () => {
  const { rows, delimiter } = parseCsv('﻿a;b\r\n"x; y";"2,5"\n\n');
  assert.equal(delimiter, ';');
  assert.deepEqual(rows, [['a', 'b'], ['x; y', '2,5']]);
});

test('cell references and ranges', () => {
  assert.deepEqual(parseCellRef("'My sheet'!$B$3"), { sheet: 'My sheet', col: 2, row: 3, address: 'B3' });
  assert.deepEqual(expandRange('B2:B4'), ['B2', 'B3', 'B4']);
  assert.deepEqual(expandRange('Sheet1!A1:C1'), ['Sheet1!A1', 'Sheet1!B1', 'Sheet1!C1']);
});

test('formatValue follows the typography of the locale', () => {
  assert.equal(formatValue(54, { unit: '%' }), '54%');
  assert.equal(formatValue(1200), '1,200');
  assert.equal(formatValue(3.2, { unit: 'days', decimals: 1 }), `3.2${NBSP}days`);
  assert.equal(formatValue(12, { unit: '%', sign: true }), '+12%');
  assert.equal(formatValue(54, { unit: '%', locale: 'fr-FR' }), `54${NNBSP}%`);
  assert.equal(formatValue(3.2, { unit: 'jours', decimals: 1, locale: 'fr-FR' }), `3,2${NBSP}jours`);
});

test('findHardNumbers ignores years and small counts', () => {
  assert.deepEqual(findHardNumbers('In 2026, 54% of employees'), ['54%']);
  assert.deepEqual(findHardNumbers('3 tips for 2027'), []);
  assert.deepEqual(findHardNumbers('A gap of {{gap}} points'), []);
  assert.deepEqual(findHardNumbers('1,200 respondents and $3.5 bn'), ['1,200', '3.5 bn']);
  assert.deepEqual(findHardNumbers('1 200 répondants et 3,5 M€'), ['1 200', '3,5 M€']);
});

test('parseFormula handles precedence and parentheses', () => {
  assert.deepEqual(parseFormula('a - b * 2'), { op: '-', a: { id: 'a' }, b: { op: '*', a: { id: 'b' }, b: { num: 2 } } });
  assert.throws(() => parseFormula('(a - b'), /parenthesis/);
});

test('facts are read from the CSV cell, and mismatches are errors', async () => {
  const file = await tempSpec({
    sources: { s: { title: 'Data', file: 'd.csv' } },
    facts: {
      ok: { source: 's', cell: 'B2', unit: '%' },
      wrong: { source: 's', cell: 'B3', value: 40 },
      delta: { formula: 'ok - wrong', unit: 'points' },
    },
    slides: [{ blocks: [{ type: 'text', text: '{{ok}} then {{wrong}}, a gap of {{delta}}' }] }],
  }, { 'd.csv': 'k;v\na;54\nb;42\n' });
  const { issues, factsUsed } = await compile(file);
  assert.deepEqual(codes(issues, 'error'), ['value-mismatch']);
  const byId = Object.fromEntries(factsUsed.map((f) => [f.id, f]));
  assert.equal(byId.ok.value, 54);
  assert.equal(byId.ok.provenance, 'd.csv › B2');
  assert.equal(byId.delta.value, 12);
  assert.match(byId.delta.provenance, /ok - wrong = 54 - 42/);
});

test('static lint catches unsourced numbers, bad sums and mixed units', async () => {
  const file = await tempSpec({
    sources: { doc: { title: 'Report', url: 'https://example.org/report' } },
    facts: {
      nosource: { value: 10, unit: '%' },
      a: { source: 'doc', value: 50, unit: '%', locator: 'p. 3' },
      b: { source: 'doc', value: 30, unit: '%', locator: 'p. 3' },
      c: { source: 'doc', value: 12, unit: 'days', locator: 'p. 4' },
      d: { source: 'doc', value: 7, unit: '%' },
    },
    slides: [{
      blocks: [
        { type: 'text', text: 'Already 45% of customers, according to {{nosource}}.' },
        { type: 'donut', items: [{ label: 'A', fact: 'a' }, { label: 'B', fact: 'b' }] },
        { type: 'bar-chart', items: [{ label: 'A', fact: 'a' }, { label: 'C', fact: 'c' }] },
        { type: 'big-number', fact: 'd', colour: 'red' },
        { type: 'chart', fact: 'a' },
      ],
    }],
  });
  const { issues } = await compile(file);
  const errors = codes(issues, 'error');
  const warnings = codes(issues, 'warning');
  for (const code of ['fact-no-source', 'parts-sum', 'mixed-units', 'unknown-block']) assert.ok(errors.includes(code), `expected error ${code}`);
  for (const code of ['hard-number', 'fact-no-locator', 'unknown-prop', 'too-many-blocks']) assert.ok(warnings.includes(code), `expected warning ${code}`);
});

test('facts are read from Excel, formulas and percentages included', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'factframe-xlsx-'));
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Results');
  ws.getCell('A1').value = 'share';
  ws.getCell('B1').value = 0.54;
  ws.getCell('B2').value = { formula: 'B1*2', result: 1.08 };
  await wb.xlsx.writeFile(path.join(dir, 'data.xlsx'));
  const file = path.join(dir, 'spec.json');
  await writeFile(file, JSON.stringify({
    sources: { x: { title: 'Workbook', file: 'data.xlsx' } },
    facts: {
      share: { source: 'x', cell: "'Results'!B1", scale: 100, unit: '%' },
      double: { source: 'x', cell: 'B2' },
    },
    slides: [{ blocks: [{ type: 'big-number', fact: 'share', label: 'test' }, { type: 'text', text: '{{double}}' }] }],
  }));
  const { issues, factsUsed } = await compile(file);
  assert.deepEqual(codes(issues, 'error'), []);
  const byId = Object.fromEntries(factsUsed.map((f) => [f.id, f]));
  assert.equal(Math.round(byId.share.value), 54);
  assert.equal(byId.share.provenance, 'data.xlsx › Results!B1');
  assert.equal(byId.double.value, 1.08);
});

test('the browser linter detects text overflowing the slide', { skip: Boolean(process.env.FACTFRAME_SKIP_BROWSER) }, async () => {
  const long = 'A text far too long to fit on a single slide. '.repeat(45);
  const file = await tempSpec({
    format: 'square',
    slides: [{ blocks: [{ type: 'title', title: 'Title' }, { type: 'text', size: 'l', text: long }] }],
  });
  const result = await run(file, { mode: 'lint' });
  assert.equal(result.ok, false);
  assert.ok(result.issues.some((i) => i.code === 'overflow'), 'expected an overflow');
  assert.ok(result.issues.some((i) => i.code === 'too-many-words'), 'expected a density warning');
});
