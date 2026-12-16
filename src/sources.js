import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** Parse a CSV file. The delimiter (; , or tab) is detected from the first line. */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const counts = { ';': 0, ',': 0, '\t': 0 };
  let quoted = false;
  for (const ch of firstLine) {
    if (ch === '"') quoted = !quoted;
    else if (!quoted && ch in counts) counts[ch] += 1;
  }
  const [best, bestCount] = Object.entries(counts).sort((a, b) => b[1] - a[1])[0];
  const delimiter = bestCount > 0 ? best : ',';

  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') inQuotes = false;
      else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === delimiter) { row.push(field); field = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += ch;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return { rows: rows.filter((r) => r.some((c) => c.trim() !== '')), delimiter };
}

/** Read a number written in French or English style: "1 200", "12,5", "1,234.5", "54 %". */
export function parseNumber(raw) {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  if (raw == null) return null;
  let s = String(raw).trim().replace(/[\s  ]/g, '').replace(/%$/, '');
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.includes(',')) {
    s = s.replace(',', '.');
  }
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s)) return null;
  return Number(s);
}

function columnIndex(letters) {
  let n = 0;
  for (const ch of letters.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}

function columnLetters(index) {
  let s = '';
  let n = index;
  while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

/** "Feuil1!B3", "'Mon onglet'!B3" or "B3" -> { sheet, col, row, address } */
export function parseCellRef(ref) {
  const text = String(ref).trim();
  const bang = text.lastIndexOf('!');
  const sheet = bang >= 0 ? text.slice(0, bang).replace(/^'(.*)'$/, '$1') : undefined;
  const a1 = (bang >= 0 ? text.slice(bang + 1) : text).replace(/\$/g, '');
  const m = /^([A-Z]{1,3})(\d+)$/i.exec(a1);
  if (!m) return null;
  return { sheet, col: columnIndex(m[1]), row: Number(m[2]), address: `${m[1].toUpperCase()}${m[2]}` };
}

/** Expand "A2:A6" (one row or one column) into cell refs, keeping the sheet prefix. */
export function expandRange(range) {
  const text = String(range).trim();
  const bang = text.lastIndexOf('!');
  const prefix = bang >= 0 ? text.slice(0, bang + 1) : '';
  const [from, to] = text.slice(bang + 1).split(':');
  const a = parseCellRef(from);
  const b = parseCellRef(to ?? from);
  if (!a || !b) return null;
  const refs = [];
  for (let r = Math.min(a.row, b.row); r <= Math.max(a.row, b.row); r += 1) {
    for (let c = Math.min(a.col, b.col); c <= Math.max(a.col, b.col); c += 1) {
      refs.push(`${prefix}${columnLetters(c)}${r}`);
    }
  }
  return refs;
}

/** The range a workbook name points to ("Sales" → "Data!$B$2:$B$6"), or null. */
function definedName(wb, name) {
  const ranges = wb.definedNames.getRanges(String(name).trim())?.ranges ?? [];
  return ranges.length === 1 ? ranges[0] : null;
}

const MAX_DOWNLOAD = 20 * 1024 * 1024;

/**
 * Where to download an online table from. A Google Sheets link ("…/edit#gid=123") becomes the CSV export
 * of that tab; any other http(s) URL is read as CSV or XLSX, from its extension or its content type.
 */
export function downloadTarget(file) {
  const google = /^https:\/\/docs\.google\.com\/spreadsheets\/d\/([\w-]+)/.exec(file);
  if (google) {
    const gid = /[#?&]gid=(\d+)/.exec(file)?.[1] ?? '0';
    return { url: `https://docs.google.com/spreadsheets/d/${google[1]}/export?format=csv&gid=${gid}`, kind: 'csv', name: 'Google Sheet' };
  }
  const name = decodeURIComponent(new URL(file).pathname.split('/').filter(Boolean).pop() ?? 'download');
  return { url: file, kind: /\.xlsx$/i.test(name) ? 'xlsx' : /\.(csv|tsv|txt)$/i.test(name) ? 'csv' : null, name };
}

async function download(file) {
  const target = downloadTarget(file);
  const res = await fetch(target.url, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`the server answered ${res.status} ${res.statusText}`);
  const type = res.headers.get('content-type') ?? '';
  if (/text\/html/i.test(type)) {
    throw new Error(target.name === 'Google Sheet'
      ? 'the Google Sheet is not public. Share it as "Anyone with the link can view", or download it and cite the file.'
      : 'the link opens a web page, not a CSV or XLSX file.');
  }
  const buffer = Buffer.from(await res.arrayBuffer());
  if (buffer.length > MAX_DOWNLOAD) throw new Error('the file is larger than 20 MB.');
  const kind = target.kind ?? (/spreadsheetml|excel/i.test(type) ? 'xlsx' : /csv|text\/plain/i.test(type) ? 'csv' : null);
  if (!kind) throw new Error(`unsupported content type "${type}" (expected CSV or XLSX).`);
  return { ...target, kind, buffer };
}

function xlsxCellValue(value) {
  if (value == null) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('result' in value) return xlsxCellValue(value.result);
    if (Array.isArray(value.richText)) return value.richText.map((p) => p.text).join('');
    if ('text' in value) return value.text;
    if ('error' in value) return null;
  }
  return value;
}

/** Loads every file source of a spec once (local, embedded or online), then answers cell lookups synchronously. */
export class SourceRegistry {
  constructor(sources = {}, baseDir = '.') {
    this.sources = sources;
    this.baseDir = baseDir;
    this.tables = new Map();
    this.loadErrors = new Map();
    this.downloads = new Map(); // source id -> ISO date of download, for online tables
  }

  async load() {
    for (const [id, src] of Object.entries(this.sources)) {
      if (src?.data != null && !src.file) {
        // Data embedded in the spec: a table (array of rows) or CSV text. Lets a spec travel without its files.
        if (typeof src.data === 'string') {
          this.tables.set(id, { kind: 'csv', name: `${id} (embedded data)`, rows: parseCsv(src.data).rows });
        } else if (Array.isArray(src.data) && src.data.every(Array.isArray)) {
          this.tables.set(id, { kind: 'csv', name: `${id} (embedded data)`, rows: src.data.map((r) => r.map((c) => (c == null ? '' : String(c)))) });
        } else {
          this.loadErrors.set(id, `"data" of source "${id}" must be a list of rows ([["label", "value"], …]) or CSV text.`);
        }
        continue;
      }
      if (!src?.file) continue;
      if (/^https?:\/\//i.test(src.file)) {
        try {
          const got = await download(src.file);
          if (got.kind === 'xlsx') {
            const { default: ExcelJS } = await import('exceljs');
            const wb = new ExcelJS.Workbook();
            await wb.xlsx.load(got.buffer);
            this.tables.set(id, { kind: 'xlsx', name: got.name, wb, defaultSheet: src.sheet });
          } else {
            this.tables.set(id, { kind: 'csv', name: got.name, rows: parseCsv(got.buffer.toString('utf8')).rows });
          }
          this.downloads.set(id, new Date().toISOString());
        } catch (err) {
          this.loadErrors.set(id, `Cannot download ${src.file}: ${err.message}`);
        }
        continue;
      }
      const file = path.resolve(this.baseDir, src.file);
      try {
        if (/\.xlsx$/i.test(file)) {
          const { default: ExcelJS } = await import('exceljs');
          const wb = new ExcelJS.Workbook();
          await wb.xlsx.readFile(file);
          this.tables.set(id, { kind: 'xlsx', file, wb, defaultSheet: src.sheet });
        } else if (/\.(csv|tsv|txt)$/i.test(file)) {
          const { rows } = parseCsv(await readFile(file, 'utf8'));
          this.tables.set(id, { kind: 'csv', file, rows });
        } else {
          this.loadErrors.set(id, `Unsupported file type: ${path.basename(file)} (expected .csv or .xlsx)`);
        }
      } catch (err) {
        this.loadErrors.set(id, `Cannot read ${src.file}: ${err.message}`);
      }
    }
    return this;
  }

  /** Returns { raw, value, address } or { error }. */
  cell(sourceId, ref) {
    if (this.loadErrors.has(sourceId)) return { error: this.loadErrors.get(sourceId) };
    const table = this.tables.get(sourceId);
    if (!table) return { error: `Source "${sourceId}" is not a data table (no "file" or "data").` };
    const parsed = parseCellRef(ref);
    if (!parsed && table.kind === 'xlsx') {
      // A name defined in the workbook (Formulas › Name Manager in Excel).
      const target = definedName(table.wb, ref);
      const refs = target && expandRange(target);
      if (refs?.length === 1) {
        const found = this.cell(sourceId, refs[0]);
        return found.error ? found : { ...found, address: `${found.address} (${String(ref).trim()})` };
      }
      if (refs) return { error: `"${ref}" names ${refs.length} cells, not one: use it as the range of a series.` };
    }
    if (!parsed) {
      return { error: `Invalid cell reference "${ref}" (expected e.g. B3 or Sheet1!B3${table.kind === 'xlsx' ? ', or a name defined in the workbook' : ''}).` };
    }
    const fileName = table.name ?? path.basename(table.file);

    if (table.kind === 'csv') {
      const raw = table.rows[parsed.row - 1]?.[parsed.col - 1];
      if (raw == null) return { error: `Cell ${parsed.address} is empty or outside the table in ${fileName}.` };
      return { raw: raw.trim(), value: parseNumber(raw), address: `${fileName} › ${parsed.address}` };
    }

    const sheetName = parsed.sheet ?? table.defaultSheet;
    const ws = sheetName ? table.wb.getWorksheet(sheetName) : table.wb.worksheets[0];
    if (!ws) return { error: `Sheet "${sheetName}" not found in ${fileName}.` };
    const raw = xlsxCellValue(ws.getCell(parsed.address).value);
    if (raw == null || raw === '') return { error: `Cell ${ws.name}!${parsed.address} is empty in ${fileName}.` };
    return { raw: String(raw), value: parseNumber(raw), address: `${fileName} › ${ws.name}!${parsed.address}` };
  }

  /**
   * The table of a source as rows of display strings, for the studio's figure picker:
   * { name, sheet?, sheets?, rows } or { error }. Large tables are cut to maxRows × maxCols.
   */
  rows(sourceId, { sheet, maxRows = 200, maxCols = 26 } = {}) {
    if (this.loadErrors.has(sourceId)) return { error: this.loadErrors.get(sourceId) };
    const table = this.tables.get(sourceId);
    if (!table) return { error: `Source "${sourceId}" is not a table (no "file" or "data").` };
    const name = table.name ?? path.basename(table.file);
    if (table.kind === 'csv') {
      return { name, rows: table.rows.slice(0, maxRows).map((r) => r.slice(0, maxCols).map((c) => String(c ?? '').trim())) };
    }
    const sheets = table.wb.worksheets.map((w) => w.name);
    const ws = (sheet && table.wb.getWorksheet(sheet)) || (table.defaultSheet && table.wb.getWorksheet(table.defaultSheet)) || table.wb.worksheets[0];
    if (!ws) return { error: `No sheet in ${name}.` };
    const rows = [];
    const height = Math.min(ws.actualRowCount ? ws.rowCount : 0, maxRows);
    const width = Math.min(ws.columnCount, maxCols);
    for (let r = 1; r <= height; r += 1) {
      const row = [];
      for (let c = 1; c <= width; c += 1) {
        const value = xlsxCellValue(ws.getCell(r, c).value);
        row.push(value == null ? '' : String(value));
      }
      rows.push(row);
    }
    return { name, sheet: ws.name, sheets, rows };
  }

  /** Cell refs of a range ("B2:B6", "Data!B2:B6") or of a name defined in the workbook; or { error }. */
  range(sourceId, ref) {
    const refs = expandRange(ref);
    if (refs) return { refs };
    const table = this.tables.get(sourceId);
    if (table?.kind === 'xlsx') {
      const target = definedName(table.wb, ref);
      const named = target && expandRange(target);
      if (named) return { refs: named };
    }
    return { error: `Invalid range "${ref}" (expected e.g. B2:B6${table?.kind === 'xlsx' ? ', or a name defined in the workbook' : ''}).` };
  }
}
