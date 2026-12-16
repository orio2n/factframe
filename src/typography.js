import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { didYouMean } from './suggest.js';

const require = createRequire(import.meta.url);

/**
 * Open-source fonts bundled with factframe (all SIL Open Font License, from Fontsource).
 * Only the Latin and Latin Extended subsets are embedded in the rendered page.
 */
export const FONT_FAMILIES = {
  Inter: { pkg: '@fontsource-variable/inter', css: 'opsz.css', category: 'sans', note: 'neutral, highly legible' },
  Manrope: { pkg: '@fontsource-variable/manrope', css: 'wght.css', category: 'sans', note: 'geometric, serious' },
  'DM Sans': { pkg: '@fontsource-variable/dm-sans', css: 'opsz.css', category: 'sans', note: 'clean, friendly' },
  'Source Sans 3': { pkg: '@fontsource-variable/source-sans-3', css: 'wght.css', category: 'sans', note: 'humanist, made for reading' },
  Archivo: { pkg: '@fontsource-variable/archivo', css: 'wght.css', category: 'sans', note: 'grotesque, newsroom' },
  'Space Grotesk': { pkg: '@fontsource-variable/space-grotesk', css: 'wght.css', category: 'sans', note: 'technical, quirky' },
  'Bricolage Grotesque': { pkg: '@fontsource-variable/bricolage-grotesque', css: 'opsz.css', category: 'sans', note: 'expressive, trendy' },
  Nunito: { pkg: '@fontsource-variable/nunito', css: 'wght.css', category: 'sans', note: 'rounded, warm' },
  Fredoka: { pkg: '@fontsource-variable/fredoka', css: 'wght.css', category: 'sans', note: 'rounded, playful' },
  Oswald: { pkg: '@fontsource-variable/oswald', css: 'wght.css', category: 'sans', note: 'condensed, punchy' },
  Fraunces: { pkg: '@fontsource-variable/fraunces', css: 'opsz.css', category: 'serif', note: 'soft editorial serif' },
  'Source Serif 4': { pkg: '@fontsource-variable/source-serif-4', css: 'opsz.css', category: 'serif', note: 'sober serif for reports' },
  'Playfair Display': { pkg: '@fontsource-variable/playfair-display', css: 'wght.css', category: 'serif', note: 'high-contrast press serif' },
  'DM Serif Display': { pkg: '@fontsource/dm-serif-display', css: '400.css', category: 'serif', note: 'elegant display serif (one weight)' },
  'Instrument Serif': { pkg: '@fontsource/instrument-serif', css: '400.css', category: 'serif', note: 'fine, minimal display serif (one weight)' },
  'JetBrains Mono': { pkg: '@fontsource-variable/jetbrains-mono', css: 'wght.css', category: 'mono', note: 'monospace, for technical accents' },
};

const ALIASES = { 'Inter Variable': 'Inter' };

const FALLBACK = {
  sans: "'Segoe UI', system-ui, -apple-system, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "Consolas, 'SF Mono', monospace",
};

const BASE = {
  numbers: null, kicker: null, quote: null, label: null,
  headingWeight: 800, headingTracking: '-0.028em', headingLeading: 1.05, headingTransform: 'none', headingScale: 1,
  subheadingWeight: 700,
  numberWeight: 800, numberTracking: '-0.045em', numberScale: 1,
  // font-variation-settings for big figures, e.g. '"opsz" 72' to tame a display optical size.
  numberVariation: 'normal',
  kickerWeight: 700, kickerTracking: '0.09em', kickerTransform: 'uppercase',
  quoteWeight: 600,
};

/** Typography presets, one per kind of infographic. */
export const TYPOGRAPHY = {
  modern: {
    label: 'Modern', usage: 'All-purpose: reports, B2B, consulting.',
    heading: 'Inter', body: 'Inter',
  },
  corporate: {
    label: 'Corporate', usage: 'Consulting, finance, HR, annual results.',
    heading: 'Manrope', body: 'Inter', kicker: 'Manrope',
    headingTracking: '-0.025em', headingLeading: 1.08, numberTracking: '-0.035em', kickerTracking: '0.08em',
  },
  editorial: {
    label: 'Editorial', usage: 'Magazines, newsletters, studies and long reads.',
    heading: 'Fraunces', body: 'Source Sans 3',
    headingWeight: 600, headingTracking: '-0.015em', headingLeading: 1.04, headingScale: 1.04,
    numberWeight: 600, numberTracking: '-0.02em', numberVariation: '"opsz" 60', quoteWeight: 500, kickerTracking: '0.12em',
  },
  newsroom: {
    label: 'Newsroom', usage: 'Data journalism and press.',
    heading: 'Playfair Display', body: 'Archivo',
    headingWeight: 800, headingTracking: '-0.01em', numberWeight: 800, numberTracking: '-0.02em',
    kickerTracking: '0.1em', quoteWeight: 700,
  },
  tech: {
    label: 'Tech', usage: 'SaaS, AI, product and developer audiences.',
    heading: 'Space Grotesk', body: 'Inter', kicker: 'JetBrains Mono',
    headingWeight: 700, headingTracking: '-0.03em', headingLeading: 1.02,
    numberWeight: 700, numberTracking: '-0.04em', kickerWeight: 600, kickerTracking: '0.03em', quoteWeight: 500,
  },
  startup: {
    label: 'Startup', usage: 'LinkedIn, marketing and social media.',
    heading: 'Bricolage Grotesque', body: 'DM Sans',
    headingTracking: '-0.035em', headingLeading: 1.0, numberTracking: '-0.04em',
  },
  playful: {
    label: 'Playful', usage: 'Education, general public, kids.',
    heading: 'Fredoka', body: 'Nunito',
    headingWeight: 600, headingTracking: '-0.01em', headingLeading: 1.08,
    numberWeight: 600, numberTracking: '-0.01em', kickerWeight: 800, kickerTracking: '0.08em',
  },
  luxury: {
    label: 'Luxury', usage: 'Premium brands, real estate, wealth management.',
    heading: 'DM Serif Display', body: 'Manrope',
    headingWeight: 400, headingTracking: '-0.01em', headingScale: 1.08, subheadingWeight: 400,
    numberWeight: 400, numberTracking: '-0.02em', numberScale: 1.05,
    kickerWeight: 600, kickerTracking: '0.22em', quoteWeight: 400,
  },
  impact: {
    label: 'Impact', usage: 'Sports, events, shock figures.',
    heading: 'Oswald', body: 'Archivo',
    headingWeight: 700, headingTracking: '-0.005em', headingLeading: 1.0, headingTransform: 'uppercase',
    numberWeight: 700, numberTracking: '-0.01em', kickerWeight: 800, kickerTracking: '0.08em', quoteWeight: 500,
  },
  institutional: {
    label: 'Institutional', usage: 'Public sector, health, annual reports.',
    heading: 'Source Serif 4', body: 'Source Sans 3', numbers: 'Source Sans 3',
    headingWeight: 700, headingTracking: '-0.015em', headingLeading: 1.1,
    numberWeight: 700, numberTracking: '-0.03em', kickerTracking: '0.08em', quoteWeight: 600,
  },
  minimal: {
    label: 'Minimal', usage: 'Design, culture, CSR and sustainability reports.',
    heading: 'Instrument Serif', body: 'Inter',
    headingWeight: 400, headingTracking: '-0.01em', headingLeading: 1.0, headingScale: 1.15, subheadingWeight: 400,
    numberWeight: 400, numberTracking: '-0.02em', numberScale: 1.1,
    kickerWeight: 600, kickerTracking: '0.14em', quoteWeight: 400,
  },
};

export const ROLES = ['heading', 'body', 'numbers', 'kicker', 'quote'];
export const TUNING = Object.keys(BASE).filter((k) => !ROLES.includes(k) && k !== 'label');

export const normalizeFamily = (name) => ALIASES[name] ?? name;

/**
 * Resolve the typography of a document. Later sources win:
 * the modern preset < brand.typography < brand.fonts < spec.typography < the override (CLI / MCP).
 * Each source is a preset name, or an object with roles (heading, body, numbers, kicker, quote),
 * tuning values (headingWeight, …) and optionally "preset".
 */
export function resolveTypography(sources, { customFamilies = [], onError = () => {} } = {}) {
  let t = { ...BASE, ...TYPOGRAPHY.modern, preset: 'modern' };
  const apply = (src, where) => {
    if (src == null) return;
    if (typeof src === 'string') {
      if (!TYPOGRAPHY[src]) {
        onError('unknown-typography', `Unknown typography "${src}". ${didYouMean(src, Object.keys(TYPOGRAPHY))}Available: ${Object.keys(TYPOGRAPHY).join(', ')}.`, where);
        return;
      }
      t = { ...BASE, ...TYPOGRAPHY[src], preset: src };
      return;
    }
    if (typeof src !== 'object') return;
    if (src.preset) apply(src.preset, where);
    for (const key of [...ROLES, ...TUNING]) {
      if (src[key] != null) t[key] = ROLES.includes(key) ? normalizeFamily(src[key]) : src[key];
    }
  };
  for (const [src, where] of sources) apply(src, where);

  for (const role of ROLES) {
    const family = t[role];
    if (family && !FONT_FAMILIES[family] && !customFamilies.includes(family)) {
      onError('unknown-font', `Unknown font "${family}" (${role}). ${didYouMean(family, Object.keys(FONT_FAMILIES))}Bundled fonts: ${Object.keys(FONT_FAMILIES).join(', ')}.`,
        { path: 'typography', hint: 'Pick a bundled font, or declare the files in the brand kit under "fontFiles".' });
      t[role] = role === 'body' ? 'Inter' : null;
    }
  }
  t.numbers ??= t.heading;
  t.kicker ??= t.body;
  t.quote ??= t.heading;
  t.families = [...new Set(ROLES.map((r) => t[r]).filter(Boolean))];
  return t;
}

const FACE_RE = /@font-face\s*{([^}]*)}/g;
const prop = (block, name) => new RegExp(`${name}:\\s*([^;]+);`).exec(block)?.[1].trim();
const cache = new Map();

/** @font-face rules (fonts embedded as data URLs) for a bundled family, Latin subsets only. */
export async function bundledFontFaces(family) {
  if (cache.has(family)) return cache.get(family);
  const spec = FONT_FAMILIES[family];
  if (!spec) return '';
  const promise = (async () => {
    const dir = path.dirname(require.resolve(spec.pkg));
    const css = await readFile(path.join(dir, spec.css), 'utf8');
    const faces = [];
    for (const [, block] of css.matchAll(FACE_RE)) {
      const file = /url\(\.\/([^)]+\.woff2)\)/.exec(block)?.[1];
      if (!file || !/-latin(-ext)?-/.test(file)) continue;
      const data = (await readFile(path.join(dir, file))).toString('base64');
      faces.push(`@font-face{font-family:'${family}';font-style:${prop(block, 'font-style') ?? 'normal'};`
        + `font-weight:${prop(block, 'font-weight') ?? '400'};font-display:block;`
        + `src:url(data:font/woff2;base64,${data}) format('woff2');unicode-range:${prop(block, 'unicode-range')};}`);
    }
    return faces.join('\n');
  })();
  cache.set(family, promise);
  return promise;
}

export function fontStack(family) {
  if (!family) return FALLBACK.sans;
  return `'${family}', ${FALLBACK[FONT_FAMILIES[family]?.category ?? 'sans']}`;
}

/** CSS custom properties consumed by styles.css. */
export function typographyVars(t) {
  return [
    `--ff-font-heading:${fontStack(t.heading)}`,
    `--ff-font-body:${fontStack(t.body)}`,
    `--ff-font-numbers:${fontStack(t.numbers)}`,
    `--ff-font-kicker:${fontStack(t.kicker)}`,
    `--ff-font-quote:${fontStack(t.quote)}`,
    `--ff-heading-weight:${t.headingWeight}`,
    `--ff-heading-tracking:${t.headingTracking}`,
    `--ff-heading-leading:${t.headingLeading}`,
    `--ff-heading-transform:${t.headingTransform}`,
    `--ff-heading-scale:${t.headingScale}`,
    `--ff-subheading-weight:${t.subheadingWeight}`,
    `--ff-number-weight:${t.numberWeight}`,
    `--ff-number-tracking:${t.numberTracking}`,
    `--ff-number-scale:${t.numberScale}`,
    `--ff-number-variation:${t.numberVariation}`,
    `--ff-kicker-weight:${t.kickerWeight}`,
    `--ff-kicker-tracking:${t.kickerTracking}`,
    `--ff-kicker-transform:${t.kickerTransform}`,
    `--ff-quote-weight:${t.quoteWeight}`,
  ].join(';');
}
