// Icons from Lucide (ISC license, see src/vendor/lucide/LICENSE): stroke icons on a 24 × 24 grid.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { escapeHtml } from './text.js';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'vendor', 'lucide', 'icons.json');
let bundle = null;
const load = () => {
  bundle ??= JSON.parse(readFileSync(FILE, 'utf8'));
  return bundle;
};

export const iconNames = () => Object.keys(load().icons);
/** The current name of an icon, given its name or an older one ("alert-triangle" → its current name). */
export const iconName = (name) => {
  const { icons, aliases } = load();
  const key = String(name);
  if (Object.hasOwn(icons, key)) return key;
  return Object.hasOwn(aliases, key) ? aliases[key] : null;
};
export const hasIcon = (name) => iconName(name) != null;
export const iconSource = () => load().source;

// "groups" finds "group": compare words without a plural s.
const stem = (w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

/** Icons ranked for a query: exact name, then names containing the words, then tags. */
export function searchIcons(query, limit = 20) {
  // Single characters and bare numbers ("building 2") say nothing about the idea.
  const words = String(query ?? '').toLowerCase().split(/[\s,-]+/).filter((w) => w.length > 1 && !/^\d+$/.test(w));
  if (!words.length) return [];
  const { icons, aliases } = load();
  const oldNames = {};
  for (const [old, current] of Object.entries(aliases)) (oldNames[current] ??= []).push(old);
  const scored = [];
  for (const [name, { tags }] of Object.entries(icons)) {
    const names = [name, ...(oldNames[name] ?? [])];
    const parts = names.flatMap((n) => n.split('-')).map(stem);
    const stems = tags.map(stem);
    let score = 0;
    for (const w of words) {
      const sw = stem(w);
      if (names.includes(w)) score += 10;
      else if (parts.includes(sw)) score += 6;
      else if (names.some((n) => n.includes(w))) score += 3;
      if (stems.includes(sw)) score += 4;
      else if (tags.some((t) => t.startsWith(w))) score += 1;
    }
    if (score) scored.push({ name, score, tags });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.name.length - b.name.length || a.name.localeCompare(b.name))
    .slice(0, limit)
    .map(({ name, tags }) => ({ name, tags }));
}

/** An inline SVG icon; its color is the text color of its box (currentColor). */
export function iconSvg(name, cls = '') {
  const icon = load().icons[iconName(name)];
  if (!icon) return '';
  const shapes = icon.shapes.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${escapeHtml(v)}"`).join(' ')}/>`);
  return `<svg class="ff-icon${cls ? ` ${cls}` : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" `
    + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" data-icon="${escapeHtml(iconName(name))}">${shapes.join('')}</svg>`;
}
