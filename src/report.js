import { describeBlocks } from './blocks/index.js';
import { FORMATS } from './formats.js';

/** The block catalogue as text (CLI and MCP guide). */
export function formatBlocks() {
  return `${describeBlocks().map((b) => {
    const props = Object.entries(b.props).map(([name, p]) => `    ${p.required ? '*' : ' '} ${name.padEnd(10)} ${p.type}${p.values ? ` (${p.values.join(' | ')})` : ''}${p.desc ? ` — ${p.desc}` : ''}`);
    return `${b.type}\n  ${b.description}\n${props.join('\n')}`;
  }).join('\n\n')}\n\n* = obligatoire. Partout : un chiffre s'écrit {{id}} dans un texte, ou "fact": "<id>".`;
}

export function formatFormats() {
  return Object.entries(FORMATS).map(([name, f]) => `${name.padEnd(18)} ${f.label}`).join('\n');
}

const ORDER = { error: 0, warning: 1, info: 2 };
const ICON = { error: '✖', warning: '⚠', info: 'ℹ' };
const COLOR = { error: 31, warning: 33, info: 36 };

export function sortIssues(issues) {
  return [...issues].sort((a, b) => (ORDER[a.level] - ORDER[b.level])
    || ((a.slide ?? 0) - (b.slide ?? 0))
    || ((a.block ?? 0) - (b.block ?? 0)));
}

/** Human-readable report for the terminal. */
export function formatIssues(issues, { color = false } = {}) {
  const paint = (code, text) => (color ? `\x1b[${code}m${text}\x1b[0m` : text);
  const lines = sortIssues(issues).map((i) => {
    const where = [
      i.slide != null ? `slide ${i.slide}` : null,
      i.block != null ? `bloc ${i.block}${i.type ? ` (${i.type})` : ''}` : null,
      i.slide == null && i.path ? i.path : null,
    ].filter(Boolean).join(' · ');
    const head = `${paint(COLOR[i.level], `${ICON[i.level]} ${i.level.padEnd(7)}`)} ${paint(2, `[${i.code}]`)} ${where ? `${where} — ` : ''}${i.message}`;
    return i.hint ? `${head}\n          ${paint(2, `→ ${i.hint}`)}` : head;
  });
  const count = (level) => issues.filter((i) => i.level === level).length;
  const summary = `${count('error')} erreur(s), ${count('warning')} avertissement(s), ${count('info')} info(s)`;
  return [...lines, lines.length ? '' : null, summary].filter((l) => l != null).join('\n');
}
