import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMATS } from './formats.js';
import { SourceRegistry } from './sources.js';
import { didYouMean } from './suggest.js';
import { TYPOGRAPHY } from './typography.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEMPLATES_DIR = path.join(ROOT, 'templates');
const SCHEMA = path.join(ROOT, 'schema', 'spec.schema.json');
// The new folder gets its own copy of the schema, so editors autocomplete the spec offline.
const SCHEMA_COPY = 'factframe.schema.json';
const SPEC = 'infographic.json';

const exists = (file) => stat(file).then(() => true, () => false);

async function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await listFiles(full, base));
    else out.push(path.relative(base, full));
  }
  return out.sort();
}

// Templates come from three places, the first one winning when two share a name:
// the project (.factframe/templates in the current folder, shared with the team through git),
// the user (~/.factframe/templates, or $FACTFRAME_HOME/templates), and factframe itself.
export function templateRoots(cwd = process.cwd()) {
  const home = process.env.FACTFRAME_HOME ?? path.join(os.homedir(), '.factframe');
  return [
    { origin: 'project', dir: path.join(cwd, '.factframe', 'templates') },
    { origin: 'personal', dir: path.join(home, 'templates') },
    { origin: 'built-in', dir: TEMPLATES_DIR },
  ];
}

/** Starting points for a new infographic: <root>/<name>/infographic.json plus its data files. */
export async function listTemplates() {
  const templates = [];
  const seen = new Set();
  for (const { origin, dir } of templateRoots()) {
    if (!await exists(dir)) continue;
    const names = (await readdir(dir, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name).sort();
    for (const name of names) {
      if (seen.has(name) || !await exists(path.join(dir, name, SPEC))) continue;
      seen.add(name);
      try {
        const spec = JSON.parse(await readFile(path.join(dir, name, SPEC), 'utf8'));
        templates.push({
          name, origin, dir: path.join(dir, name), format: spec.format ?? 'linkedin-portrait', typography: spec.typography ?? 'modern',
          slides: spec.slides?.length ?? 0, description: spec.description ?? '',
        });
      } catch {
        // A broken template is skipped rather than blocking every other one.
      }
    }
  }
  return templates;
}

async function templateDir(name) {
  const templates = await listTemplates();
  const found = templates.find((t) => t.name === name);
  if (!found) {
    const names = templates.map((t) => t.name);
    throw new Error(`Unknown template "${name}". ${didYouMean(name, names)}Available templates: ${names.join(', ')}.`);
  }
  return found.dir;
}

const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;

/**
 * Save a spec as a template, with copies of its local data files and brand kit, so a team can start
 * new infographics from it. Its sources are marked as example data (the linter then reminds whoever
 * uses the template to replace them), unless keepSources is set.
 * options: global (save for this user instead of this project), description, force, keepSources.
 */
export async function saveTemplate(specFile, name, { global = false, description, force = false, keepSources = false } = {}) {
  if (!NAME.test(String(name))) throw new Error('Template names use lowercase letters, digits and dashes: "monthly-kpis".');
  const root = templateRoots().find((r) => r.origin === (global ? 'personal' : 'project')).dir;
  const target = path.join(root, name);
  if (await exists(target)) {
    if (!force) throw new Error(`A template named "${name}" already exists in ${target}. Use --force to replace it.`);
    await rm(target, { recursive: true, force: true });
  }
  const source = path.resolve(specFile);
  const base = path.dirname(source);
  const spec = JSON.parse(await readFile(source, 'utf8'));
  delete spec.$schema;
  const copies = [];
  const used = new Set();
  const copy = async (from, wanted) => {
    let rel = wanted.replace(/\\/g, '/');
    for (let n = 2; used.has(rel); n += 1) rel = wanted.replace(/(\.[^.]+)?$/, `-${n}$1`);
    used.add(rel);
    await mkdir(path.dirname(path.join(target, rel)), { recursive: true });
    await copyFile(from, path.join(target, rel));
    copies.push(path.join(target, rel));
    return rel;
  };
  for (const src of Object.values(spec.sources ?? {})) {
    if (!src || typeof src !== 'object') continue;
    if (src.file && !/^https?:\/\//i.test(src.file)) src.file = await copy(path.resolve(base, src.file), `data/${path.basename(src.file)}`);
    if (!keepSources && (src.file || src.data != null)) {
      src.document = `Example data shipped with the factframe template "${name}": replace it with yours`;
    }
  }
  if (typeof spec.brand === 'string' && /[\\/]|\.json$/i.test(spec.brand)) {
    const brandFile = path.resolve(base, spec.brand);
    const brand = JSON.parse(await readFile(brandFile, 'utf8'));
    const brandDir = path.dirname(brandFile);
    if (brand.logo) brand.logo = await copy(path.resolve(brandDir, brand.logo), `brand/${path.basename(brand.logo)}`).then((r) => r.replace(/^brand\//, ''));
    for (const faces of Object.values(brand.fontFiles ?? {})) {
      for (const face of faces) face.file = await copy(path.resolve(brandDir, face.file), `brand/fonts/${path.basename(face.file)}`).then((r) => r.replace(/^brand\//, ''));
    }
    await mkdir(path.join(target, 'brand'), { recursive: true });
    await writeFile(path.join(target, 'brand', 'brand.json'), `${JSON.stringify(brand, null, 2)}\n`);
    copies.push(path.join(target, 'brand', 'brand.json'));
    spec.brand = 'brand/brand.json';
  }
  if (description) spec.description = description;
  else spec.description ??= `Saved from ${path.basename(source)} on ${new Date().toISOString().slice(0, 10)}.`;
  await mkdir(target, { recursive: true });
  await writeFile(path.join(target, SPEC), `${JSON.stringify(spec, null, 2)}\n`);
  return { dir: target, origin: global ? 'personal' : 'project', files: [path.join(target, SPEC), ...copies] };
}

/** Delete a project or personal template (built-in ones cannot be removed). */
export async function removeTemplate(name, { global = false } = {}) {
  if (!NAME.test(String(name))) throw new Error(`No template named "${name}".`);
  const dir = path.join(templateRoots().find((r) => r.origin === (global ? 'personal' : 'project')).dir, name);
  if (!await exists(path.join(dir, SPEC))) throw new Error(`No ${global ? 'personal' : 'project'} template named "${name}" (in ${dir}).`);
  await rm(dir, { recursive: true, force: true });
  return dir;
}

function customize(spec, { title, format, typography }) {
  if (format != null && !FORMATS[format]) throw new Error(`Unknown format "${format}". ${didYouMean(format, Object.keys(FORMATS))}Available formats: ${Object.keys(FORMATS).join(', ')}.`);
  if (typography != null && !TYPOGRAPHY[typography]) {
    throw new Error(`Unknown typography "${typography}". ${didYouMean(typography, Object.keys(TYPOGRAPHY))}Available: ${Object.keys(TYPOGRAPHY).join(', ')}.`);
  }
  return {
    ...spec,
    ...(title ? { title } : {}),
    ...(format ? { format } : {}),
    ...(typography ? { typography } : {}),
  };
}

/**
 * Copy a template into `dir`. Existing files are never overwritten unless `force` is set.
 * Returns the paths written.
 */
export async function initProject(dir, { template = 'carousel', title, format, typography, force = false } = {}) {
  const from = await templateDir(template);
  const to = path.resolve(dir);
  const files = [...await listFiles(from), SCHEMA_COPY];
  if (!force) {
    const taken = [];
    for (const file of files) if (await exists(path.join(to, file))) taken.push(file);
    if (taken.length) {
      throw new Error(`${to} already contains ${taken.join(', ')}. Choose another folder, or use --force to overwrite.`);
    }
  }
  const written = [];
  for (const file of files) {
    const target = path.join(to, file);
    await mkdir(path.dirname(target), { recursive: true });
    if (file === SCHEMA_COPY) {
      await writeFile(target, await readFile(SCHEMA));
    } else if (file === SPEC) {
      const spec = customize(JSON.parse(await readFile(path.join(from, file), 'utf8')), { title, format, typography });
      spec.$schema = `./${SCHEMA_COPY}`;
      await writeFile(target, `${JSON.stringify(spec, null, 2)}\n`);
    } else {
      await writeFile(target, await readFile(path.join(from, file)));
    }
    written.push(target);
  }
  return written;
}

/**
 * A template as one self-contained spec: every "file" source is replaced by its rows in "data",
 * for clients that cannot read or write files (e.g. through the MCP server).
 */
export async function templateSpec(name, options = {}) {
  const from = await templateDir(name);
  const spec = customize(JSON.parse(await readFile(path.join(from, SPEC), 'utf8')), options);
  delete spec.$schema;
  const registry = await new SourceRegistry(spec.sources, from).load();
  for (const [id, src] of Object.entries(spec.sources ?? {})) {
    if (!src.file || /^https?:\/\//i.test(src.file)) continue;
    const table = registry.rows(id, { maxRows: 1000, maxCols: 52 });
    if (table.error) throw new Error(table.error);
    src.data = table.rows;
    delete src.file;
  }
  return spec;
}
