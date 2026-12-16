#!/usr/bin/env node
// Rebuilds src/vendor/lucide/icons.json from a Lucide release (ISC license):
//   npm pack lucide-static && tar -xzf lucide-static-*.tgz
//   node scripts/update-icons.js package
// Keeps each icon's shapes, its first search tags and the old names (aliases) that still point to it.
import { copyFile, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = process.argv[2];
if (!from) {
  process.stderr.write('Usage: node scripts/update-icons.js <extracted lucide-static package folder>\n');
  process.exit(2);
}
const nodes = JSON.parse(await readFile(path.join(from, 'icon-nodes.json'), 'utf8'));
const tags = JSON.parse(await readFile(path.join(from, 'tags.json'), 'utf8'));
const { version } = JSON.parse(await readFile(path.join(from, 'package.json'), 'utf8'));
const icons = {};
for (const name of Object.keys(nodes).sort()) {
  icons[name] = {
    shapes: nodes[name].map(([tag, { key, ...attrs }]) => [tag, attrs]),
    tags: (tags[name] ?? []).slice(0, 12),
  };
}
// Aliases: icons/<old-name>.svg files that draw exactly the same shapes as a current icon.
const body = (svg) => svg.replace(/<!--[\s\S]*?-->/, '').replace(/class="[^"]*"/, '').replace(/\s+/g, ' ').trim();
const files = (await readdir(path.join(from, 'icons'))).filter((f) => f.endsWith('.svg'));
const byBody = new Map();
for (const f of files) {
  const name = f.slice(0, -4);
  if (icons[name]) byBody.set(body(await readFile(path.join(from, 'icons', f), 'utf8')), name);
}
const aliases = {};
for (const f of files) {
  const name = f.slice(0, -4);
  if (icons[name]) continue;
  const target = byBody.get(body(await readFile(path.join(from, 'icons', f), 'utf8')));
  if (target) aliases[name] = target;
}
const out = path.join(ROOT, 'src', 'vendor', 'lucide');
await writeFile(path.join(out, 'icons.json'), JSON.stringify({ source: `lucide-static ${version}`, license: 'ISC', icons, aliases }));
await copyFile(path.join(from, 'LICENSE'), path.join(out, 'LICENSE'));
process.stdout.write(`${Object.keys(icons).length} icons and ${Object.keys(aliases).length} aliases from lucide-static ${version}\n`);
