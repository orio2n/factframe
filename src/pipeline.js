import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { launchBrowser } from './browser.js';
import { compile } from './compile.js';
import { domChecks } from './lint/dom.js';

export function slugify(text) {
  return String(text)
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'infographie';
}

function sourcesNote(compiled) {
  const { title, sources, factsUsed } = compiled;
  const ids = Object.keys(sources);
  const name = (id) => sources[id]?.short ?? sources[id]?.title ?? id;
  const esc = (v) => String(v ?? '').replace(/\|/g, '\\|');
  // The same cell can be shown as a named fact and inside a series: one row per value shown.
  const merged = new Map();
  for (const f of factsUsed) {
    const key = `${f.provenance}|${f.display}`;
    const prev = merged.get(key);
    merged.set(key, prev ? { ...prev, slides: [...new Set([...prev.slides, ...f.slides])].sort((a, b) => a - b) } : f);
  }
  const rows = [...merged.values()]
    .sort((a, b) => a.slides[0] - b.slides[0])
    .map((f) => `| ${f.slides.join(', ')} | ${esc(f.display)} | ${esc(f.value)} | ${esc([...new Set(f.sourceIds.map(name))].join(' ; '))} | ${esc(f.provenance ?? '—')} |`);
  const list = ids.map((id, i) => {
    const s = sources[id];
    const meta = [s.publisher, s.date].filter(Boolean).join(', ');
    const where = s.url ?? s.document ?? (s.file ? `fichier ${s.file}` : 'non précisé');
    return `${i + 1}. **${s.title ?? id}**${meta ? ` — ${meta}` : ''}. ${where}${s.accessed ? ` (consulté le ${s.accessed})` : ''}`;
  });
  return `# Note de sources — ${title}

Générée par factframe le ${new Date().toISOString().slice(0, 10)}. Chaque chiffre affiché est listé avec sa valeur exacte et l'endroit où le vérifier.

| Slide(s) | Chiffre affiché | Valeur exacte | Source | Emplacement |
|---|---|---|---|---|
${rows.join('\n')}

## Sources

${list.join('\n')}
`;
}

async function openPage(browser, compiled, deviceScaleFactor) {
  const { width, height } = compiled.format;
  const page = await browser.newPage({ viewport: { width: width + 96, height: height + 96 }, deviceScaleFactor });
  await page.setContent(compiled.html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready.then(() => true));
  return page;
}

/** Small PNGs of every slide (longest side ≈ maxSize px), so an agent can look at its work. */
async function renderPreviews(browser, compiled, maxSize) {
  const { width, height } = compiled.format;
  const page = await openPage(browser, compiled, maxSize / Math.max(width, height));
  try {
    const slides = page.locator('.ff-slide');
    const previews = [];
    for (let i = 0, n = await slides.count(); i < n; i += 1) {
      previews.push({ slide: i + 1, png: await slides.nth(i).screenshot({ animations: 'disabled' }) });
    }
    return previews;
  } finally {
    await page.close();
  }
}

/**
 * Compile, lint in a real browser, and (mode "render") export.
 * Exports are refused while the linter reports errors, unless `force` is set.
 * `input` is a spec path or { spec, baseDir }. Pass `browser` to reuse an open one (it is left open).
 * `previews: true` (or { maxSize }) adds small PNGs of every slide to the result, errors or not.
 */
export async function run(input, options = {}) {
  const {
    mode = 'render', out, format, force = false, staticOnly = false,
    png = true, pdf = true, html = true, previews = false,
  } = options;
  const compiled = await compile(input, { format });
  const { issues } = compiled;
  const result = { ok: false, compiled, issues: issues.list, files: [], previews: [] };
  if (staticOnly) {
    result.ok = issues.errors.length === 0;
    return result;
  }

  const browser = options.browser ?? await launchBrowser();
  let page;
  try {
    const { scale, minFontPx, maxWords } = compiled.format;
    page = await openPage(browser, compiled, scale);
    issues.push(...await page.evaluate(domChecks, { minFontPx, maxWords }));
    result.ok = issues.errors.length === 0;
    if (previews) {
      result.previews = await renderPreviews(browser, compiled, previews.maxSize ?? 800);
    }
    if (mode !== 'render' || (!result.ok && !force)) return result;

    const outDir = path.resolve(out ?? path.join(compiled.baseDir, 'out'));
    await mkdir(outDir, { recursive: true });
    const name = options.name ?? slugify(compiled.title);
    const save = async (file, content) => {
      await writeFile(file, content);
      result.files.push(file);
    };

    if (html) await save(path.join(outDir, `${name}.html`), compiled.html);
    if (png) {
      const slides = page.locator('.ff-slide');
      const count = await slides.count();
      for (let i = 0; i < count; i += 1) {
        const file = path.join(outDir, count > 1 ? `${name}-${String(i + 1).padStart(2, '0')}.png` : `${name}.png`);
        await slides.nth(i).screenshot({ path: file, animations: 'disabled' });
        result.files.push(file);
      }
    }
    if (pdf) {
      await page.emulateMedia({ media: 'print' });
      const file = path.join(outDir, `${name}.pdf`);
      await page.pdf({ path: file, printBackground: true, preferCSSPageSize: true });
      result.files.push(file);
    }
    await save(path.join(outDir, `${name}.sources.md`), sourcesNote(compiled));
    await save(path.join(outDir, `${name}.sources.json`), JSON.stringify({
      title: compiled.title,
      format: compiled.format.name,
      sources: compiled.sources,
      facts: compiled.factsUsed.map(({ id, value, display, unit, sourceIds, provenance, slides }) => ({ id, value, display, unit, sources: sourceIds, provenance, slides })),
    }, null, 2));
    return result;
  } finally {
    await page?.close().catch(() => {});
    if (!options.browser) await browser.close();
  }
}
