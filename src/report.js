import { describeBlocks } from './blocks/index.js';
import { FORMATS } from './formats.js';
import { FONT_FAMILIES, TYPOGRAPHY } from './typography.js';

/** The block catalogue as text (CLI and MCP guide). */
export function formatBlocks() {
  return `${describeBlocks().map((b) => {
    const props = Object.entries(b.props).map(([name, p]) => `    ${p.required ? '*' : ' '} ${name.padEnd(10)} ${p.type}${p.values ? ` (${p.values.join(' | ')})` : ''}${p.desc ? ` — ${p.desc}` : ''}`);
    return `${b.type}\n  ${b.description}\n${props.join('\n')}`;
  }).join('\n\n')}\n\n* = required. Anywhere: a figure is written {{id}} in a text, or "fact": "<id>".`;
}

export function formatFormats() {
  return Object.entries(FORMATS).map(([name, f]) => `${name.padEnd(18)} ${f.label}`).join('\n');
}

/** Typography presets and bundled fonts as text (CLI and MCP guide). */
export function formatTypography() {
  const presets = Object.entries(TYPOGRAPHY).map(([name, t]) => {
    const extra = [t.numbers && t.numbers !== t.heading ? `numbers ${t.numbers}` : null, t.kicker ? `kicker ${t.kicker}` : null].filter(Boolean);
    return `${name.padEnd(14)} ${t.heading} / ${t.body}${extra.length ? ` (${extra.join(', ')})` : ''}\n${' '.repeat(15)}${t.usage}`;
  });
  const fonts = Object.entries(FONT_FAMILIES).map(([name, f]) => `${name.padEnd(20)} ${f.category.padEnd(6)} ${f.note}`);
  return `Typography presets (heading / body):\n\n${presets.join('\n')}\n\nBundled fonts (SIL Open Font License):\n\n${fonts.join('\n')}`;
}

/** Templates as text (CLI). */
export function formatTemplates(templates) {
  const width = Math.max(10, ...templates.map((t) => t.name.length + 1));
  return templates.map((t) => `${t.name.padEnd(width)} ${t.format}, ${t.slides} slide${t.slides === 1 ? '' : 's'}, ${t.typography} typography${t.origin && t.origin !== 'built-in' ? ` (${t.origin})` : ''}\n${' '.repeat(width + 1)}${t.description}`).join('\n');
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
      i.block != null ? `block ${i.block}${i.type ? ` (${i.type})` : ''}` : null,
      i.slide == null && i.path ? i.path : null,
    ].filter(Boolean).join(' · ');
    const head = `${paint(COLOR[i.level], `${ICON[i.level]} ${i.level.padEnd(7)}`)} ${paint(2, `[${i.code}]`)} ${where ? `${where} — ` : ''}${i.message}`;
    return i.hint ? `${head}\n          ${paint(2, `→ ${i.hint}`)}` : head;
  });
  const count = (level, word) => {
    const n = issues.filter((i) => i.level === level).length;
    return `${n} ${word}${n === 1 ? '' : 's'}`;
  };
  const summary = `${count('error', 'error')}, ${count('warning', 'warning')}, ${count('info', 'note')}`;
  return [...lines, lines.length ? '' : null, summary].filter((l) => l != null).join('\n');
}
