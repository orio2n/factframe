import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BLOCKS, COMMON_PROPS } from './blocks/index.js';
import { brandCss, loadBrand, logoDataUrl } from './brand.js';
import { FactStore } from './facts.js';
import { getFormat } from './formats.js';
import { Issues } from './issues.js';
import { SourceRegistry } from './sources.js';
import { escapeHtml, findHardNumbers } from './text.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SPEC_KEYS = ['$schema', 'title', 'description', 'format', 'locale', 'brand', 'tone', 'footer', 'sources', 'facts', 'slides'];
const SLIDE_KEYS = ['blocks', 'tone', 'valign', 'footer', 'notes'];
const TONES = ['default', 'accent', 'dark'];
const VALIGNS = ['auto', 'top', 'center', 'bottom', 'between'];

const LABELS = {
  fr: { source: 'Source', sources: 'Sources', colon: ' :' },
  en: { source: 'Source', sources: 'Sources', colon: ':' },
};

/**
 * Accepts a path to a JSON spec, or { spec, baseDir } for a spec passed in memory
 * (baseDir resolves the relative paths of file sources and brand files).
 */
export async function loadSpec(input) {
  if (input && typeof input === 'object') {
    if (!input.spec || typeof input.spec !== 'object' || Array.isArray(input.spec)) {
      throw new Error('La spec doit être un objet JSON.');
    }
    return { spec: input.spec, file: null, baseDir: path.resolve(input.baseDir ?? process.cwd()) };
  }
  const file = path.resolve(String(input));
  let spec;
  try {
    spec = JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    throw new Error(`Spec illisible (${file}) : ${err.message}`);
  }
  return { spec, file, baseDir: path.dirname(file) };
}

function checkKeys(obj, allowed, where, issues, what) {
  for (const key of Object.keys(obj ?? {})) {
    if (!allowed.includes(key)) {
      issues.warn('unknown-prop', `Propriété inconnue « ${key} » ${what} (ignorée).`, {
        ...where,
        hint: `Propriétés acceptées : ${allowed.join(', ')}.`,
      });
    }
  }
}

function checkSources(spec, registry, issues) {
  for (const [id, src] of Object.entries(spec.sources ?? {})) {
    const at = { path: `sources.${id}` };
    if (!src || typeof src !== 'object') {
      issues.error('invalid-source', `La source « ${id} » doit être un objet.`, at);
      continue;
    }
    if (!src.title) issues.warn('source-no-title', `La source « ${id} » n'a pas de "title" lisible par le lecteur.`, at);
    if (!src.file && !src.url && !src.document) {
      issues.warn('source-unverifiable', src.data
        ? `La source « ${id} » contient ses données mais ne dit pas d'où elles viennent.`
        : `La source « ${id} » n'a ni "file", ni "url", ni "document" : personne ne pourra la vérifier.`, {
        ...at,
        hint: 'Ajoute l\'URL de la publication, ou "document": "Rapport annuel 2025, Acme" pour une source papier.',
      });
    }
    if (registry.loadErrors.has(id)) issues.error('source-unreadable', registry.loadErrors.get(id), at);
  }
}

function validateProps(block, def, where, issues) {
  const allowed = [...COMMON_PROPS, ...Object.keys(def.props)];
  checkKeys(block, allowed, where, issues, `dans le bloc ${def.type}`);
  for (const [name, prop] of Object.entries(def.props)) {
    const value = block[name];
    if (value == null) {
      if (prop.required) {
        issues.error('missing-prop', `Le bloc ${def.type} attend "${name}"${prop.desc ? ` (${prop.desc})` : ''}.`, where);
      }
      continue;
    }
    if (prop.type === 'enum' && !prop.values.includes(value)) {
      issues.error('invalid-prop', `"${name}" vaut « ${value} » ; valeurs possibles : ${prop.values.join(', ')}.`, where);
    }
    if (prop.type === 'array' && !Array.isArray(value)) {
      issues.error('invalid-prop', `"${name}" doit être une liste.`, where);
    }
  }
}

/** Compile a spec into one HTML document (one <section> per slide) and collect static issues. */
export async function compile(input, options = {}) {
  const { spec, file, baseDir } = await loadSpec(input);
  const issues = new Issues();
  checkKeys(spec, SPEC_KEYS, { path: '(racine)' }, issues, 'à la racine de la spec');

  const formatName = options.format ?? spec.format ?? 'linkedin-portrait';
  let format;
  try {
    format = getFormat(formatName);
  } catch (err) {
    issues.error('unknown-format', err.message, { path: 'format' });
    format = getFormat('linkedin-portrait');
  }
  const locale = spec.locale ?? 'fr-FR';
  const lang = locale.slice(0, 2).toLowerCase();
  const labels = LABELS[lang] ?? LABELS.en;
  const brand = await loadBrand(spec.brand, baseDir);
  const registry = await new SourceRegistry(spec.sources, baseDir).load();
  checkSources(spec, registry, issues);

  const store = new FactStore({ spec, registry, issues, locale });
  store.resolveDeclared();

  const slides = Array.isArray(spec.slides) ? spec.slides : [];
  if (!slides.length) issues.error('no-slides', 'La spec ne contient aucune slide ("slides" vide ou absent).', { path: 'slides' });

  const logo = await logoDataUrl(brand);
  const footer = spec.footer ?? {};
  const sourcesUsed = new Set();
  const slidesHtml = [];

  slides.forEach((slide, s) => {
    const slideWhere = { slide: s + 1, path: `slides[${s}]` };
    checkKeys(slide, SLIDE_KEYS, slideWhere, issues, 'dans la slide');
    const tone = slide.tone ?? spec.tone ?? 'default';
    const valign = slide.valign ?? 'auto';
    if (!TONES.includes(tone)) issues.error('invalid-prop', `"tone" vaut « ${tone} » ; valeurs possibles : ${TONES.join(', ')}.`, slideWhere);
    if (!VALIGNS.includes(valign)) issues.error('invalid-prop', `"valign" vaut « ${valign} » ; valeurs possibles : ${VALIGNS.join(', ')}.`, slideWhere);

    const slideSources = new Set();
    const blocks = Array.isArray(slide.blocks) ? slide.blocks : [];
    if (!blocks.length) issues.error('empty-slide', 'Cette slide n\'a aucun bloc.', slideWhere);
    if (blocks.length > 4) {
      issues.warn('too-many-blocks', `${blocks.length} blocs sur une slide : c'est trop dense.`, {
        ...slideWhere,
        hint: 'Une idée par slide. Répartis le contenu sur plusieurs slides.',
      });
    }

    const blocksHtml = blocks.map((block, b) => {
      const def = BLOCKS[block?.type];
      const where = { slide: s + 1, block: b + 1, type: block?.type, path: `slides[${s}].blocks[${b}]` };
      if (!def) {
        issues.error('unknown-block', `Type de bloc inconnu « ${block?.type} ».`, {
          ...where,
          hint: `Blocs disponibles : ${Object.keys(BLOCKS).join(', ')}.`,
        });
        return '';
      }
      validateProps(block, def, where, issues);
      const ctx = makeContext({ store, issues, where, format, locale, spec, slideIndex: s, slideSources });
      let inner = '';
      try {
        inner = def.render(block, ctx);
      } catch (err) {
        issues.error('render-failed', `Le bloc ${def.type} n'a pas pu être rendu : ${err.message}`, where);
      }
      const align = block.align === 'center' ? ' ff-align-center' : '';
      return `<div class="ff-block ff-block--${def.type}${align}" data-block="${b + 1}" data-type="${def.type}">${inner}</div>`;
    });

    for (const id of slideSources) sourcesUsed.add(id);
    const names = [...new Set([...slideSources].map((id) => spec.sources?.[id]?.short ?? spec.sources?.[id]?.title ?? id))].map(escapeHtml);
    const sourcesLine = names.length
      ? `<span class="ff-footer-label">${names.length > 1 ? labels.sources : labels.source}${labels.colon}</span> ${names.join(' ; ')}`
      : '';
    const meta = [
      logo ? `<img class="ff-logo" src="${logo}" alt="">` : '',
      footer.left ? `<span>${escapeHtml(footer.left)}</span>` : '',
      slides.length > 1 && footer.pageNumbers !== false ? `<span class="ff-page">${s + 1}/${slides.length}</span>` : '',
    ].join('');
    const showFooter = slide.footer !== false && (sourcesLine || meta);
    if (slide.footer === false && names.length) {
      issues.error('hidden-sources', 'Cette slide affiche des chiffres mais son pied de page (et donc ses sources) est masqué.', slideWhere);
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
    if (!store.used.has(id)) issues.info('unused-fact', `Le chiffre « ${id} » est déclaré mais jamais affiché.`, { path: `facts.${id}` });
  }

  const css = await readFile(path.join(HERE, 'styles.css'), 'utf8');
  const title = spec.title ?? (file ? path.basename(file, '.json') : 'Infographie');
  const html = `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>${await brandCss(brand)}</style>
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
    html,
    issues,
    sources: spec.sources ?? {},
    sourcesUsed: [...sourcesUsed],
    factsUsed: [...store.used.values()].map(({ fact, slides: on }) => ({ ...fact, slides: [...on].sort((a, b) => a - b) })),
  };
}

function makeContext({ store, issues, where, format, locale, spec, slideIndex, slideSources }) {
  const slideNo = slideIndex + 1;
  const ctx = {
    format,
    locale,
    where,
    wide: format.width > format.height,
    error: (code, message, hint) => issues.error(code, message, { ...where, hint }),
    warn: (code, message, hint) => issues.warn(code, message, { ...where, hint }),

    use(fact) {
      if (!fact) return;
      store.markUsed(fact, slideNo);
      for (const id of fact.sourceIds ?? []) slideSources.add(id);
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
          ctx.warn('hard-number', `Chiffre saisi en dur, sans source : ${hard.map((h) => `« ${h} »`).join(', ')}.`,
            'Déclare-le dans "facts" avec sa source et écris {{id}} dans le texte.');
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

    /** Items of a chart: from "series" (cell ranges) or "items" ([{ label, fact }]). */
    items(props) {
      let items = [];
      if (props.series) {
        items = store.series(props.series, where);
      } else if (Array.isArray(props.items)) {
        items = props.items.map((item, i) => {
          if (!item?.fact) {
            ctx.error('missing-prop', `items[${i}] n'a pas de "fact".`, 'Chaque élément est { "label": "…", "fact": "<id>" }.');
            return { label: item?.label ?? '', fact: null };
          }
          return { label: item.label ?? '', fact: store.resolve(item.fact, where) };
        });
      } else {
        ctx.error('missing-prop', 'Attendu "items" (liste de { label, fact }) ou "series" (plage de cellules).');
      }
      items = items.filter((it) => it.fact?.ok);
      items.forEach((it) => ctx.use(it.fact));
      return items;
    },

    /** Charts must not mix units. */
    checkUnits(items) {
      const units = new Set(items.map((it) => it.fact.unit ?? ''));
      if (units.size > 1) {
        ctx.error('mixed-units', `Ce graphique mélange plusieurs unités (${[...units].map((u) => u || 'sans unité').join(', ')}).`,
          'Un graphique = une seule unité. Sépare les mesures en deux blocs.');
        return false;
      }
      return true;
    },

    color: (i) => `var(--ff-series-${(i % 8) + 1})`,
  };
  return ctx;
}
