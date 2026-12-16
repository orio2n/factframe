import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import ExcelJS from 'exceljs';
import { compile } from '../src/compile.js';
import { sourcesNote } from '../src/pipeline.js';
import { downloadTarget } from '../src/sources.js';

const codes = (issues, level) => issues.list.filter((i) => !level || i.level === level).map((i) => i.code);

async function workbook() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('Data');
  [['mode', 'share'], ['Hybrid', 54], ['On site', 31], ['Remote', 15]].forEach((row, r) => row.forEach((v, c) => { ws.getCell(r + 1, c + 1).value = v; }));
  wb.definedNames.add('Data!$B$2', 'HybridShare');
  wb.definedNames.add('Data!$A$2:$A$4', 'Modes');
  wb.definedNames.add('Data!$B$2:$B$4', 'Shares');
  return wb;
}

test('Excel names: a named cell is a fact, a named range is a series', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'factframe-names-'));
  await (await workbook()).xlsx.writeFile(path.join(dir, 'book.xlsx'));
  const spec = {
    sources: { b: { title: 'Workbook', file: 'book.xlsx' } },
    facts: { hybrid: { source: 'b', cell: 'HybridShare', unit: '%' } },
    slides: [{ blocks: [
      { type: 'big-number', fact: 'hybrid', label: 'hybrid' },
      { type: 'donut', series: { source: 'b', labels: 'Modes', values: 'Shares', unit: '%' } },
    ] }],
  };
  const { issues, factsUsed } = await compile({ spec, baseDir: dir });
  assert.deepEqual(codes(issues, 'error'), []);
  const hybrid = factsUsed.find((f) => f.id === 'hybrid');
  assert.equal(hybrid.value, 54);
  assert.equal(hybrid.provenance, 'book.xlsx › Data!B2 (HybridShare)');
  assert.deepEqual(factsUsed.filter((f) => f.id.startsWith('b:')).map((f) => f.value), [54, 31, 15]);

  const wrong = await compile({ spec: { ...spec, facts: { hybrid: { source: 'b', cell: 'Shares' } } }, baseDir: dir });
  assert.ok(wrong.issues.list.some((i) => i.code === 'source-cell' && /names 3 cells/.test(i.message)));
  const unknown = await compile({ spec: { ...spec, facts: { hybrid: { source: 'b', cell: 'Nope' } } }, baseDir: dir });
  assert.ok(unknown.issues.list.some((i) => i.code === 'source-cell' && /name defined in the workbook/.test(i.message)));
});

test('Google Sheets links become the CSV export of their tab', () => {
  assert.deepEqual(downloadTarget('https://docs.google.com/spreadsheets/d/1AbC-d_9/edit#gid=1234'),
    { url: 'https://docs.google.com/spreadsheets/d/1AbC-d_9/export?format=csv&gid=1234', kind: 'csv', name: 'Google Sheet' });
  assert.equal(downloadTarget('https://docs.google.com/spreadsheets/d/1AbC/edit').url, 'https://docs.google.com/spreadsheets/d/1AbC/export?format=csv&gid=0');
  assert.deepEqual(downloadTarget('https://example.org/files/survey%202026.xlsx'), { url: 'https://example.org/files/survey%202026.xlsx', kind: 'xlsx', name: 'survey 2026.xlsx' });
});

test('online CSV and XLSX tables are downloaded, dated and checked', async (t) => {
  const xlsx = Buffer.from(await (await workbook()).xlsx.writeBuffer());
  const server = http.createServer((req, res) => {
    if (req.url === '/data.csv') {
      res.writeHead(200, { 'content-type': 'text/csv' });
      res.end('mode,share\nHybrid,54\nOn site,31\n');
    } else if (req.url === '/export') {
      res.writeHead(200, { 'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      res.end(xlsx);
    } else if (req.url === '/private.csv') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end('<html>Sign in</html>');
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  await new Promise((ok) => server.listen(0, '127.0.0.1', ok));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const compiled = await compile({ spec: {
    sources: {
      csv: { title: 'Online CSV', file: `${base}/data.csv` },
      book: { title: 'Online workbook', file: `${base}/export` },
      private: { title: 'Private', file: `${base}/private.csv` },
      gone: { title: 'Gone', file: `${base}/missing.csv` },
    },
    facts: {
      a: { source: 'csv', cell: 'B2', unit: '%' },
      b: { source: 'book', cell: 'HybridShare', unit: '%' },
    },
    slides: [{ blocks: [{ type: 'text', text: '{{a}} and {{b}}' }] }],
  } });
  const { issues, factsUsed, downloads } = compiled;
  const byId = Object.fromEntries(factsUsed.map((f) => [f.id, f]));
  assert.equal(byId.a.value, 54);
  assert.equal(byId.a.provenance, 'data.csv › B2');
  assert.equal(byId.b.value, 54);
  assert.ok(downloads.csv && downloads.book);
  const unreadable = issues.list.filter((i) => i.code === 'source-unreadable').map((i) => i.message);
  assert.equal(unreadable.length, 2);
  assert.ok(unreadable.some((m) => /web page, not a CSV/.test(m)));
  assert.ok(unreadable.some((m) => /404/.test(m)));

  // The source notes say where the data was downloaded from, and when.
  const note = sourcesNote(compiled);
  assert.match(note, new RegExp(`data downloaded from ${base}/data.csv \\(downloaded \\d{4}-\\d\\d-\\d\\d \\d\\d:\\d\\d UTC\\)`));
});

