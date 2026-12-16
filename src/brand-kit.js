// `factframe brand`: a brand kit generated from one accent color, with the contrast checks that matter.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mixHex } from './brand.js';
import { TYPOGRAPHY } from './typography.js';

const DEFAULT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'brands', 'default.json');
const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

export function normalizeHex(value) {
  const m = HEX.exec(String(value ?? '').trim());
  if (!m) throw new Error(`"${value}" is not a hex color: write it like #1B64BE.`);
  const h = m[1].length === 3 ? [...m[1]].map((c) => c + c).join('') : m[1];
  return `#${h.toUpperCase()}`;
}

const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
function luminance(hex) {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrast(a, b) {
  const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}
const distance = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));

/** The accent, darkened just enough to reach `ratio` on `background` (or lightened on a dark one). */
function reach(accent, background, ratio, toward) {
  for (let t = 0; t <= 1; t += 0.02) {
    const candidate = mixHex(accent, toward, t).toUpperCase();
    if (contrast(candidate, background) >= ratio) return candidate;
  }
  return toward.toUpperCase();
}

/**
 * Build a brand kit from an accent color: light and dark palettes, chart series that start with the
 * accent, and the contrast report. Returns { brand, checks: [{ what, ratio, needed, ok, level, fix? }] }.
 */
export async function brandFromAccent({ accent, name, typography, logo }) {
  const a = normalizeHex(accent);
  if (typography != null && !TYPOGRAPHY[typography]) throw new Error(`Unknown typography "${typography}".`);
  const base = JSON.parse(await readFile(DEFAULT, 'utf8'));
  const light = base.colors;
  const dark = base.dark;
  const onAccent = contrast(a, '#FFFFFF') >= contrast(a, light.text) ? '#FFFFFF' : light.text;
  const darkAccent = reach(mixHex(a, '#FFFFFF', 0.25).toUpperCase(), dark.background, 4.5, '#FFFFFF');
  const series = (accentColor, palette) => [accentColor, ...palette.filter((c) => distance(c, accentColor) > 90)].slice(0, 8);

  const brand = {
    name: name ?? 'My brand',
    ...(typography ? { typography } : {}),
    colors: {
      accent: a,
      onAccent,
      track: mixHex(a, '#FFFFFF', 0.8).toUpperCase(),
      dim: mixHex(a, '#FFFFFF', 0.66).toUpperCase(),
      series: series(a, light.series),
    },
    dark: {
      accent: darkAccent,
      onAccent: dark.background,
      track: mixHex(darkAccent, dark.background, 0.7).toUpperCase(),
      dim: mixHex(darkAccent, dark.background, 0.5).toUpperCase(),
      series: series(darkAccent, dark.series),
    },
    ...(logo ? { logo } : {}),
  };

  // Small text on accent slides (footers, notes) is a mix of the accent and the text color;
  // when that mix is too faint, use the text color itself.
  const faint = mixHex(a, onAccent, 0.88).toUpperCase();
  if (contrast(faint, a) < 4.5) brand.accentTone = { muted: onAccent };
  const mutedOnAccent = brand.accentTone?.muted ?? faint;

  const check = (what, fg, bg, needed, level, fix) => {
    const ratio = contrast(fg, bg);
    return { what, ratio: Math.round(ratio * 100) / 100, needed, ok: ratio >= needed, level, ...(ratio < needed && fix ? { fix } : {}) };
  };
  const checks = [
    check('Accent figures and titles on the page', a, light.background, 3, 'error', `use ${reach(a, light.background, 3, light.text)} or darker`),
    check('Small accent text on the page (A4 kickers, chart labels)', a, light.background, 4.5, 'warning', `use ${reach(a, light.background, 4.5, light.text)} or darker for small text`),
    check('Text on accent covers and callouts', onAccent, a, 4.5, 'error', 'choose a darker or a lighter accent'),
    check('Small text on accent covers (footer)', mutedOnAccent, a, 4.5, 'error', 'choose a darker or a lighter accent'),
    check('Accent on dark slides', darkAccent, dark.background, 4.5, 'error'),
  ];
  return { brand, checks };
}
