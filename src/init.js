import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FORMATS } from './formats.js';
import { parseCsv } from './sources.js';
import { TYPOGRAPHY } from './typography.js';

const TEMPLATES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'templates');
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

/** Starting points for a new infographic: templates/<name>/infographic.json plus its data files. */
export async function listTemplates() {
  const names = (await readdir(TEMPLATES_DIR, { withFileTypes: true })).filter((e) => e.isDirectory()).map((e) => e.name);
  const templates = [];
  for (const name of names.sort()) {
    const spec = JSON.parse(await readFile(path.join(TEMPLATES_DIR, name, SPEC), 'utf8'));
    templates.push({ name, format: spec.format, typography: spec.typography, slides: spec.slides.length, description: spec.description });
  }
  return templates;
}

async function templateDir(name) {
  const names = (await listTemplates()).map((t) => t.name);
  if (!names.includes(name)) throw new Error(`Unknown template "${name}". Available templates: ${names.join(', ')}.`);
  return path.join(TEMPLATES_DIR, name);
}

function customize(spec, { title, format, typography }) {
  if (format != null && !FORMATS[format]) throw new Error(`Unknown format "${format}". Available formats: ${Object.keys(FORMATS).join(', ')}`);
  if (typography != null && !TYPOGRAPHY[typography]) {
    throw new Error(`Unknown typography "${typography}". Available: ${Object.keys(TYPOGRAPHY).join(', ')}.`);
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
  const files = await listFiles(from);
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
    if (file === SPEC) {
      const spec = customize(JSON.parse(await readFile(path.join(from, file), 'utf8')), { title, format, typography });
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
  for (const src of Object.values(spec.sources ?? {})) {
    if (!src.file) continue;
    src.data = parseCsv(await readFile(path.join(from, src.file), 'utf8')).rows;
    delete src.file;
  }
  return spec;
}
