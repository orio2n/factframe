import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOCKS, COMMON_PROPS } from './blocks/index.js';
import { brandCss, loadBrand, logoDataUrl } from './brand.js';
import { FactStore } from './facts.js';
import { getFormat } from './formats.js';
import { Issues } from './issues.js';
import { SourceRegistry } from './sources.js';
import { hasIcon, iconSvg, searchIcons } from './icons.js';
import { describeJsonError } from './json-error.js';
import { didYouMean } from './suggest.js';
import { escapeHtml, findHardNumbers } from './text.js';
import { resolveTypography } from './typography.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SPEC_KEYS = ['$schema', 'title', 'description', 'comment', 'format', 'locale', 'brand', 'typography', 'tone', 'footer', 'sources', 'facts', 'slides'];
export const SLIDE_KEYS = ['blocks', 'tone', 'valign', 'footer', 'notes', 'comment'];
export const TONES = ['default', 'accent', 'dark'];
export const VALIGNS = ['auto', 'top', 'center', 'bottom', 'between'];
// Templates mark their example sources with this phrase in "document" (see templates/).
const TEMPLATE_MARK = 'shipped with the factframe template';

// Words printed on the slides themselves follow the content's locale.
const LABELS = {
  en: { source: 'Source', sources: 'Sources', colon: ':' },
  fr: { source: 'Source', sources: 'Sources', colon: ' :' },
  de: { source: 'Quelle', sources: 'Quellen', colon: ':' },
  es: { source: 'Fuente', sources: 'Fuentes', colon: ':' },
};

/**
 * Accepts a path to a JSON spec, or { spec, baseDir } for a spec passed in memory
 * (baseDir resolves the relative paths of file sources and brand files).
 */
export async function loadSpec(input) {
  if (input && typeof input === 'object') {
    if (!input.spec || typeof input.spec !== 'object' || Array.isArray(input.spec)) {
      throw new Error('The spec must be a JSON object.');
    }
    return { spec: input.spec, file: null, baseDir: path.resolve(input.baseDir ?? process.cwd()) };
  }
  const file = path.resolve(String(input));
  let text;
  try {
    text = await readFile(file, 'utf8');
  } catch (err) {
    throw new Error(err.code === 'ENOENT' ? `No spec at ${file}. Create one with "factframe init <folder>".` : `Cannot read the spec (${file}): ${err.message}`);
  }
  let spec;
  try {
    spec = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    const where = describeJsonError(text);
    if (!where) throw new Error(`The spec is not valid JSON (${file}): ${err.message}`);
    throw new Error(`The spec is not valid JSON (${path.basename(file)}, line ${where.line}, column ${where.column}): ${where.reason}\n\n${where.snippet}`);
  }
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw new Error(`The spec must be a JSON object ({ … }), in ${file}.`);
  return { spec, file, baseDir: path.dirname(file) };
}

function checkKeys(obj, allowed, where, issues, what) {
  for (const key of Object.keys(obj ?? {})) {
    if (!allowed.includes(key)) {
      issues.warn('unknown-prop', `Unknown property "${key}" ${what} (ignored).`, {
        ...where,
        hint: `${didYouMean(key, allowed)}Accepted properties: ${allowed.join(', ')}.`,
      });
    }
  }
}

function checkSources(spec, registry, issues) {
  for (const [id, src] of Object.entries(spec.sources ?? {})) {
    const at = { path: `sources.${id}` };
    if (!src || typeof src !== 'object') {
      issues.error('invalid-source', `Source "${id}" must be an object.`, at);
      continue;
    }
    if (!src.title) issues.warn('source-no-title', `Source "${id}" has no "title" for the reader.`, at);
    if (String(src.document ?? '').includes(TEMPLATE_MARK)) {
      issues.warn('template-data', `Source "${id}" still holds the template's example data: its figures are not real.`, {
        ...at,
        hint: 'Replace the data, the title and the "document" of this source with your own before publishing.',
      });
    }
    if (!src.file && !src.url && !src.document) {
      issues.warn('source-unverifiable', src.data
        ? `Source "${id}" carries its data but does not say where it comes from.`
        : `Source "${id}" has no "file", "url" or "document": nobody can check it.`, {
        ...at,
        hint: 'Add the URL of the publication, or "document": "Acme annual report 2025" for an offline source.',
      });
    }
    if (registry.loadErrors.has(id)) issues.error('source-unreadable', registry.loadErrors.get(id), at);
  }
}

function validateProps(block, def, where, issues) {
  const allowed = [...COMMON_PROPS, ...Object.keys(def.props)];
  checkKeys(block, allowed, where, issues, `in block ${def.type}`);
  for (const [name, prop] of Object.entries(def.props)) {
    const value = block[name];
    if (value == null) {
      if (prop.required) {
        issues.error('missing-prop', `Block ${def.type} needs "${name}"${prop.desc ? ` (${prop.desc})` : ''}.`, where);
      }
      continue;
    }
    if (prop.type === 'enum' && !prop.values.includes(value)) {
      issues.error('invalid-prop', `"${name}" is "${value}"; allowed values: ${prop.values.join(', ')}.`, { ...where, hint: didYouMean(value, prop.values).trim() || undefined });
    }
    if (prop.type === 'array' && !Array.isArray(value)) {
      issues.error('invalid-prop', `"${name}" must be a list.`, where);
    }
  }
}

/**
 * Compile a spec into one HTML document (one <section> per slide) and collect static issues.
 * options.format and options.typography override the spec; options.editable marks texts for the studio.
 */
export async function compile(input, options = {}) {
  const { spec, file, baseDir } = await loadSpec(input);
  const issues = new Issues();
  checkKeys(spec, SPEC_KEYS, { path: '(root)' }, issues, 'at the root of the spec');

  let format;
  try {
    format = getFormat(options.format ?? spec.format ?? 'linkedin-portrait');
  } catch (err) {
    issues.error('unknown-format', err.message, { path: 'format' });
    format = getFormat('linkedin-portrait');
  }
  const locale = spec.locale ?? 'en-US';
  const labels = LABELS[locale.slice(0, 2).toLowerCase()] ?? LABELS.en;
  const brand = await loadBrand(spec.brand, baseDir);
  const typography = resolveTypography([
    [brand.typography, { path: 'brand.typography' }],
    [brand.fonts, { path: 'brand.fonts' }],
    [spec.typography, { path: 'typography' }],
    [options.typography, { path: '--typography' }],
  ], {
    customFamilies: Object.keys(brand.fontFiles ?? {}),
    onError: (code, message, where) => issues.error(code, message, where),
  });
  const registry = await new SourceRegistry(spec.sources, baseDir).load();
  checkSources(spec, registry, issues);

  const store = new FactStore({ spec, registry, issues, locale });
  store.resolveDeclared();

  const slides = Array.isArray(spec.slides) ? spec.slides : [];
  if (!slides.length) issues.error('no-slides', 'The spec has no slides ("slides" is empty or missing).', { path: 'slides' });

  const logo = await logoDataUrl(brand);
  const footer = spec.footer ?? {};
  const sourcesUsed = new Set();
  const slidesHtml = [];

  slides.forEach((slide, s) => {
    const slideWhere = { slide: s + 1, path: `slides[${s}]` };
    checkKeys(slide, SLIDE_KEYS, slideWhere, issues, 'in the slide');
    const tone = slide.tone ?? spec.tone ?? 'default';
    const valign = slide.valign ?? 'auto';
    if (!TONES.includes(tone)) issues.error('invalid-prop', `"tone" is "${tone}"; allowed values: ${TONES.join(', ')}.`, { ...slideWhere, hint: didYouMean(tone, TONES).trim() || undefined });
    if (!VALIGNS.includes(valign)) issues.error('invalid-prop', `"valign" is "${valign}"; allowed values: ${VALIGNS.join(', ')}.`, { ...slideWhere, hint: didYouMean(valign, VALIGNS).trim() || undefined });

    const slideSources = new Set();
    const blocks = Array.isArray(slide.blocks) ? slide.blocks : [];
    if (!blocks.length) issues.error('empty-slide', 'This slide has no blocks.', slideWhere);
    if (blocks.length > 4) {
      issues.warn('too-many-blocks', `${blocks.length} blocks on one slide: too dense.`, {
        ...slideWhere,
        hint: 'One idea per slide. Spread the content over several slides.',
      });
    }

    const blocksHtml = blocks.map((block, b) => {
      const def = BLOCKS[block?.type];
      const where = { slide: s + 1, block: b + 1, type: block?.type, path: `slides[${s}].blocks[${b}]` };
      if (!def) {
        issues.error('unknown-block', `Unknown block type "${block?.type}".`, {
          ...where,
          hint: `${didYouMean(block?.type, Object.keys(BLOCKS))}Available blocks: ${Object.keys(BLOCKS).join(', ')}.`,
        });
        return '';
      }
      validateProps(block, def, where, issues);
      const ctx = makeContext({ store, issues, where, format, locale, spec, slideIndex: s, slideSources, editable: Boolean(options.editable) });
      let inner = '';
      try {
        inner = def.render(block, ctx);
      } catch (err) {
        issues.error('render-failed', `Block ${def.type} could not be rendered: ${err.message}`, where);
      }
      const align = block.align === 'center' ? ' ff-align-center' : '';
      return `<div class="ff-block ff-block--${def.type}${align}" data-block="${b + 1}" data-type="${def.type}">${inner}</div>`;
    });

    for (const id of slideSources) sourcesUsed.add(id);
    const names = [...new Set([...slideSources].map((id) => spec.sources?.[id]?.short ?? spec.sources?.[id]?.title ?? id))].map(escapeHtml);
    const sourcesLine = names.length
      ? `<span class="ff-footer-label">${names.length > 1 ? labels.sources : labels.source}${labels.colon}</span> ${names.join('; ')}`
      : '';
    const meta = [
      logo ? `<img class="ff-logo" src="${logo}" alt="">` : '',
      footer.left ? `<span>${escapeHtml(footer.left)}</span>` : '',
      slides.length > 1 && footer.pageNumbers !== false ? `<span class="ff-page">${s + 1}/${slides.length}</span>` : '',
    ].join('');
    const showFooter = slide.footer !== false && (sourcesLine || meta);
    if (slide.footer === false && names.length) {
      issues.error('hidden-sources', 'This slide shows figures but its footer (and so its sources) is hidden.', slideWhere);
    }

    slidesHtml.push(
      `<section class="ff-slide ff-tone-${tone} ff-valign-${valign}" data-slide="${s + 1}" `
      + `style="width:${format.width}px;height:${format.height}px;font-size:${format.base}px;--ff-pad:${format.pad}px">`
      + `<div class="ff-content">${blocksHtml.join('')}</div>`
      + (showFooter ? `<footer class="ff-footer"><div class="ff-footer-sources">${sourcesLine}</div><div class="ff-footer-meta">${meta}</div></footer>` : '')
      + '</section>',
    );
  });

  for (const id of Object.keys(spec.facts ?? {})) {
    if (!store.used.has(id)) issues.info('unused-fact', `Fact "${id}" is declared but never shown.`, { path: `facts.${id}` });
  }
  const sorted = (set) => [...set].sort((a, b) => a - b);
  const used = [...store.used.values()];

  const css = await readFile(path.join(HERE, 'styles.css'), 'utf8');
  const title = spec.title ?? (file ? path.basename(file, '.json') : 'Infographic');
  const html = `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>${await brandCss(brand, typography)}</style>
<style>${css}</style>
<style>@page{size:${format.width}px ${format.height}px;margin:0}</style>
</head>
<body>
${slidesHtml.join('\n')}
</body>
</html>
`;

  return {
    file,
    baseDir,
    title,
    format,
    locale,
    typography,
    html,
    issues,
    sources: spec.sources ?? {},
    downloads: Object.fromEntries(registry.downloads),
    sourcesUsed: [...sourcesUsed],
    // Facts shown on the slides, and facts only used to compute what is shown (formula inputs, earlier ranks).
    factsUsed: used.filter((u) => u.slides.size).map(({ fact, slides: on }) => ({ ...fact, slides: sorted(on) })),
    factsInputs: used.filter((u) => !u.slides.size).map(({ fact, inputSlides }) => ({ ...fact, slides: sorted(inputSlides) })),
    // Every declared fact, shown or not, as resolved (for the studio).
    factsDeclared: Object.keys(spec.facts ?? {}).map((id) => store.cache.get(id)).filter(Boolean),
  };
}

function makeContext({ store, issues, where, format, locale, spec, slideIndex, slideSources, editable }) {
  const slideNo = slideIndex + 1;
  const ctx = {
    format,
    locale,
    where,
    wide: format.width > format.height,
    error: (code, message, hint) => issues.error(code, message, { ...where, hint }),
    warn: (code, message, hint) => issues.warn(code, message, { ...where, hint }),

    /**
     * Mark a fact as shown on this slide (or, with shown: false, only used to compute what is shown), and
     * the inputs of a formula as used: the source notes then trace a computed figure back to its cells.
     */
    use(fact, { shown = true } = {}) {
      if (!fact) return;
      store.markUsed(fact, slideNo, shown);
      for (const id of fact.sourceIds ?? []) slideSources.add(id);
      for (const input of fact.inputs ?? []) ctx.use(input, { shown: false });
    },

    hasSource: (id) => Boolean(spec.sources?.[id]),
    useSource: (id) => slideSources.add(id),
    allSources: () => Object.entries(spec.sources ?? {}),

    /** Resolve a fact reference (id or inline { source, cell }) and mark it as shown on this slide. */
    fact(ref) {
      const fact = store.resolve(ref, where);
      ctx.use(fact);
      return fact;
    },

    factHtml(fact, cls = '') {
      if (!fact) return '';
      return `<span class="ff-fact${cls ? ` ${cls}` : ''}" data-fact="${escapeHtml(fact.id)}">${escapeHtml(fact.display)}</span>`;
    },

    /** Escape a text, render **bold** and {{fact}} placeholders, and flag numbers typed by hand. */
    text(str, { numbers = true } = {}) {
      if (str == null || str === '') return '';
      const value = String(str);
      if (numbers) {
        const hard = findHardNumbers(value);
        if (hard.length) {
          ctx.warn('hard-number', `Number typed by hand, with no source: ${hard.map((h) => `"${h}"`).join(', ')}.`,
            'Declare it in "facts" with its source and write {{id}} in the text.');
        }
      }
      return escapeHtml(value)
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\{\{\s*([\w.:-]+)\s*\}\}/g, (_, id) => {
          const fact = ctx.fact(id);
          return fact ? ctx.factHtml(fact) : `<span class="ff-fact ff-missing">{{${escapeHtml(id)}}}</span>`;
        })
        .replace(/\n/g, '<br>');
    },

    /**
     * Items of a chart: from "series" (cell ranges) or "items" ([{ label, fact }]). With use: false, the
     * block marks which items it shows itself.
     */
    items(props, { use = true } = {}) {
      let items = [];
      if (props.series) {
        items = store.series(props.series, where);
      } else if (Array.isArray(props.items)) {
        items = props.items.map((item, i) => {
          if (!item?.fact) {
            ctx.error('missing-prop', `items[${i}] has no "fact".`, 'Each item is { "label": "…", "fact": "<id>" }.');
            return { label: item?.label ?? '', fact: null };
          }
          return { label: item.label ?? '', fact: store.resolve(item.fact, where) };
        });
      } else {
        ctx.error('missing-prop', 'Expected "items" (a list of { label, fact }) or "series" (a range of cells).');
      }
      items = items.filter((it) => it.fact?.ok);
      if (use) items.forEach((it) => ctx.use(it.fact));
      return items;
    },

    /**
     * Values read from a range ({ source, labels, values, unit… }), one fact per cell, in order. Cells that
     * fail are kept as null so rows stay aligned; their error is already reported.
     */
    series(def, { shown = true } = {}) {
      const items = store.series(def, where);
      for (const it of items) if (it.fact?.ok) ctx.use(it.fact, { shown }); else it.fact = null;
      return items;
    },

    /** Row labels: a list, or a range of a table source. Null once an error is reported. */
    labels: (source, labels, what) => store.labels(source, labels, where, what),

    /** Charts must not mix units. */
    checkUnits(items) {
      const units = new Set(items.map((it) => it.fact.unit ?? ''));
      if (units.size > 1) {
        ctx.error('mixed-units', `This chart mixes several units (${[...units].map((u) => u || 'no unit').join(', ')}).`,
          'One chart, one unit. Split the measures into two blocks.');
        return false;
      }
      return true;
    },

    color: (i) => `var(--ff-series-${(i % 8) + 1})`,

    /** In the studio, marks an element with the block property it shows ("title", "items.2.text"), so it can be edited in place. */
    prop: (name) => (editable ? ` data-prop="${escapeHtml(name)}"` : ''),

    /** A Lucide icon by name; an unknown name is an error that suggests close names. */
    icon(name, cls = '') {
      if (name == null || name === '') return '';
      if (!hasIcon(name)) {
        const close = searchIcons(String(name).replace(/[^a-z0-9]+/gi, ' '), 6).map((i) => i.name);
        ctx.error('unknown-icon', `Unknown icon "${name}".`,
          `${close.length ? `Close names: ${close.join(', ')}. ` : ''}Search with "factframe icons <word>".`);
        return '';
      }
      return iconSvg(name, cls);
    },
  };
  return ctx;
}
