import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundledFontFaces, typographyVars } from './typography.js';

const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COLOR_KEYS = ['background', 'surface', 'text', 'muted', 'line', 'accent', 'onAccent', 'track', 'dim'];

/** A brand kit: a built-in name ("default"), a path to a JSON file, or an inline object. */
export async function loadBrand(ref, baseDir) {
  let brand;
  let brandDir = baseDir;
  if (ref && typeof ref === 'object') {
    brand = ref;
  } else {
    const name = ref ?? 'default';
    const isPath = /[\\/]|\.json$/i.test(name);
    const file = isPath ? path.resolve(baseDir, name) : path.join(PACKAGE_ROOT, 'brands', `${name}.json`);
    try {
      brand = JSON.parse(await readFile(file, 'utf8'));
    } catch (err) {
      throw new Error(`Cannot read brand kit "${name}" (${file}): ${err.message}`);
    }
    brandDir = path.dirname(file);
  }
  const defaults = JSON.parse(await readFile(path.join(PACKAGE_ROOT, 'brands', 'default.json'), 'utf8'));
  return {
    ...defaults,
    ...brand,
    colors: { ...defaults.colors, ...brand.colors },
    dark: { ...defaults.dark, ...brand.dark },
    dir: brandDir,
  };
}

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
}

/** Mix two hex colors: t = 0 gives a, t = 1 gives b. */
export function mixHex(a, b, t) {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return `#${ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

function toneVars(colors) {
  const lines = COLOR_KEYS.map((k) => `--ff-${k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}:${colors[k]};`);
  (colors.series ?? []).forEach((c, i) => lines.push(`--ff-series-${i + 1}:${c};`));
  return lines.join('');
}

const FONT_FORMATS = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' };

/** Embedded @font-face rules for every family the typography uses (bundled or from the brand kit). */
async function fontFaces(brand, typography) {
  const faces = [];
  for (const family of typography.families) {
    const custom = brand.fontFiles?.[family];
    if (!custom) {
      faces.push(await bundledFontFaces(family));
      continue;
    }
    for (const f of custom) {
      const file = path.resolve(brand.dir, f.file);
      const data = (await readFile(file)).toString('base64');
      const ext = path.extname(file).slice(1).toLowerCase();
      faces.push(`@font-face{font-family:'${family}';font-style:${f.style ?? 'normal'};font-weight:${f.weight ?? '400'};font-display:block;`
        + `src:url(data:font/${ext};base64,${data}) format('${FONT_FORMATS[ext] ?? ext}');}`);
    }
  }
  return faces.join('\n');
}

export async function logoDataUrl(brand) {
  if (!brand.logo) return null;
  const file = path.resolve(brand.dir, brand.logo);
  const ext = path.extname(file).slice(1).toLowerCase();
  const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
  return `data:${mime};base64,${(await readFile(file)).toString('base64')}`;
}

export async function brandCss(brand, typography) {
  const c = brand.colors;
  const accentTone = {
    ...c,
    background: c.accent,
    surface: mixHex(c.accent, c.onAccent, 0.12),
    text: c.onAccent,
    muted: mixHex(c.accent, c.onAccent, 0.88),
    line: mixHex(c.accent, c.onAccent, 0.3),
    accent: c.onAccent,
    onAccent: c.accent,
    track: mixHex(c.accent, c.onAccent, 0.3),
    dim: mixHex(c.accent, c.onAccent, 0.45),
    series: [c.onAccent, mixHex(c.accent, c.onAccent, 0.6), mixHex(c.accent, c.onAccent, 0.35)],
    ...brand.accentTone,
  };
  return `${await fontFaces(brand, typography)}
.ff-slide{${toneVars(c)}${typographyVars(typography)};--ff-radius:${brand.radius ?? 0.6}em;}
.ff-slide.ff-tone-dark{${toneVars(brand.dark)}}
.ff-slide.ff-tone-accent{${toneVars(accentTone)}}`;
}
