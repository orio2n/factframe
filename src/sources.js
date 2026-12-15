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

/** Loads every file source of a spec once, then answers cell lookups synchronously. */
export class SourceRegistry {
  constructor(sources = {}, baseDir = '.') {
    this.sources = sources;
    this.baseDir = baseDir;
    this.tables = new Map();
    this.loadErrors = new Map();
  }

  async load() {
    for (const [id, src] of Object.entries(this.sources)) {
      if (src?.data != null && !src.file) {
        // Data embedded in the spec: a table (array of rows) or CSV text. Lets a spec travel without its files.
        if (typeof src.data === 'string') {
          this.tables.set(id, { kind: 'csv', name: `${id} (données intégrées)`, rows: parseCsv(src.data).rows });
        } else if (Array.isArray(src.data) && src.data.every(Array.isArray)) {
          this.tables.set(id, { kind: 'csv', name: `${id} (données intégrées)`, rows: src.data.map((r) => r.map((c) => (c == null ? '' : String(c)))) });
        } else {
          this.loadErrors.set(id, `"data" de la source « ${id} » doit être un tableau de lignes ([["libellé", "valeur"], …]) ou un texte CSV.`);
        }
        continue;
      }
      if (!src?.file) continue;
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
          this.loadErrors.set(id, `Type de fichier non pris en charge : ${path.basename(file)} (attendu .csv ou .xlsx)`);
        }
      } catch (err) {
        this.loadErrors.set(id, `Impossible de lire ${src.file} : ${err.message}`);
      }
    }
    return this;
  }

  /** Returns { raw, value, address } or { error }. */
  cell(sourceId, ref) {
    if (this.loadErrors.has(sourceId)) return { error: this.loadErrors.get(sourceId) };
    const table = this.tables.get(sourceId);
    if (!table) return { error: `La source « ${sourceId} » n'est pas un fichier de données.` };
    const parsed = parseCellRef(ref);
    if (!parsed) return { error: `Référence de cellule invalide « ${ref} » (attendu par ex. B3 ou Feuil1!B3).` };
    const fileName = table.name ?? path.basename(table.file);

    if (table.kind === 'csv') {
      const raw = table.rows[parsed.row - 1]?.[parsed.col - 1];
      if (raw == null) return { error: `La cellule ${parsed.address} est vide ou hors du tableau dans ${fileName}.` };
      return { raw: raw.trim(), value: parseNumber(raw), address: `${fileName} › ${parsed.address}` };
    }

    const sheetName = parsed.sheet ?? table.defaultSheet;
    const ws = sheetName ? table.wb.getWorksheet(sheetName) : table.wb.worksheets[0];
    if (!ws) return { error: `Onglet « ${sheetName} » introuvable dans ${fileName}.` };
    const raw = xlsxCellValue(ws.getCell(parsed.address).value);
    if (raw == null || raw === '') return { error: `La cellule ${ws.name}!${parsed.address} est vide dans ${fileName}.` };
    return { raw: String(raw), value: parseNumber(raw), address: `${fileName} › ${ws.name}!${parsed.address}` };
  }
}
