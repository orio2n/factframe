import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const COLOR_KEYS = ['background', 'surface', 'text', 'muted', 'line', 'accent', 'onAccent', 'track', 'dim'];

// Fonts bundled with the package, embedded in the HTML so rendering is identical on every machine.
const BUNDLED_FONTS = {
  'Inter Variable': [
    { file: '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2', weight: '100 900', range: 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD' },
    { file: '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2', weight: '100 900', range: 'U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF' },
  ],
};

export async function loadBrand(ref, baseDir) {
  let brand;
  let brandDir = baseDir;
  if (ref && typeof ref === 'object') {
    brand = ref;
  } else {
    const name = ref ?? 'default';
    const isPath = /[\\/]|\.json$/i.test(name);
    const file = isPath ? path.resolve(baseDir, name) : path.join(PACKAGE_ROOT, 'brands', `${name}.json`);
    brand = JSON.parse(await readFile(file, 'utf8'));
    brandDir = path.dirname(file);
  }
  const defaults = JSON.parse(await readFile(path.join(PACKAGE_ROOT, 'brands', 'default.json'), 'utf8'));
  return {
    ...defaults,
    ...brand,
    colors: { ...defaults.colors, ...brand.colors },
    dark: { ...defaults.dark, ...brand.dark },
    fonts: { ...defaults.fonts, ...brand.fonts },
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

async function fontFaces(brand) {
  const faces = [];
  const families = new Set([brand.fonts.heading, brand.fonts.body]);
  for (const family of families) {
    const custom = brand.fontFiles?.[family];
    const files = custom
      ? custom.map((f) => ({ ...f, path: path.resolve(brand.dir, f.file) }))
      : (BUNDLED_FONTS[family] ?? []).map((f) => ({ ...f, path: require.resolve(f.file) }));
    for (const f of files) {
      const data = (await readFile(f.path)).toString('base64');
      const ext = path.extname(f.path).slice(1).toLowerCase();
      const fmt = { woff2: 'woff2', woff: 'woff', ttf: 'truetype', otf: 'opentype' }[ext] ?? ext;
      faces.push(
        `@font-face{font-family:'${family}';font-style:${f.style ?? 'normal'};font-weight:${f.weight ?? '400'};font-display:block;`
        + `src:url(data:font/${ext};base64,${data}) format('${fmt}');${f.range ? `unicode-range:${f.range};` : ''}}`,
      );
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

export async function brandCss(brand) {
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
  const stack = (f) => `'${f}', 'Inter', 'Segoe UI', system-ui, sans-serif`;
  return `${await fontFaces(brand)}
.ff-slide{${toneVars(c)}--ff-font-heading:${stack(brand.fonts.heading)};--ff-font-body:${stack(brand.fonts.body)};--ff-radius:${brand.radius ?? 0.6}em;}
.ff-slide.ff-tone-dark{${toneVars(brand.dark)}}
.ff-slide.ff-tone-accent{${toneVars(accentTone)}}`;
}
