// The agent skill and the plugin's commands (skills/<name>/SKILL.md): valid frontmatter, and every
// command listed in the main skill and the README.
import assert from 'node:assert/strict';
import { readdir, readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.join(import.meta.dirname, '..');
const SKILLS = path.join(ROOT, 'skills');

/** The frontmatter of a skill, read as the plain `key: value` YAML subset the skills use. */
function frontmatter(text, where) {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text.replace(/\r\n/g, '\n'));
  assert.ok(m, `${where}: no frontmatter`);
  const fields = {};
  for (const line of m[1].split('\n')) {
    const at = line.indexOf(': ');
    assert.ok(at > 0, `${where}: "${line}" is not a "key: value" line`);
    const key = line.slice(0, at);
    const raw = line.slice(at + 2).trim();
    if (raw.startsWith('"')) {
      fields[key] = JSON.parse(raw);
    } else {
      // A plain YAML scalar must not contain ": " or " #", nor start with an indicator character.
      assert.ok(!/: | #/.test(raw) && !/^[[\]{}>|*&!%@`'-]/.test(raw), `${where}: quote the value of ${key}`);
      fields[key] = raw === 'true' ? true : raw === 'false' ? false : raw;
    }
  }
  return fields;
}

const commands = async () => {
  const names = [];
  for (const entry of await readdir(SKILLS, { withFileTypes: true })) {
    if (entry.isDirectory() && entry.name !== 'factframe') names.push(entry.name);
  }
  return names.sort();
};

test('every skill has a valid frontmatter named after its folder', async () => {
  for (const name of ['factframe', ...await commands()]) {
    const file = path.join(SKILLS, name, 'SKILL.md');
    const fields = frontmatter(await readFile(file, 'utf8'), `skills/${name}`);
    assert.equal(fields.name, name);
    assert.ok(fields.description?.length >= 40 && fields.description.length <= 1024, `${name}: description length`);
    if (name !== 'factframe') {
      assert.equal(fields['disable-model-invocation'], true, `${name}: commands run only when the user types them`);
      assert.ok(fields['argument-hint'], `${name}: argument-hint`);
    }
  }
});

test('every command is listed in the main skill and the README, and its links resolve', async () => {
  const names = await commands();
  assert.ok(names.length >= 10);
  const main = await readFile(path.join(SKILLS, 'factframe', 'SKILL.md'), 'utf8');
  const readme = await readFile(path.join(ROOT, 'README.md'), 'utf8');
  for (const name of names) {
    assert.ok(main.includes(`/factframe:${name}`), `${name} missing from skills/factframe/SKILL.md`);
    assert.ok(readme.includes(`/factframe:${name}`), `${name} missing from README.md`);
    const text = await readFile(path.join(SKILLS, name, 'SKILL.md'), 'utf8');
    for (const [, link] of text.matchAll(/\]\(([^)#]+\.md)\)/g)) {
      assert.ok(await stat(path.join(SKILLS, name, link)).then(() => true, () => false), `${name}: broken link ${link}`);
    }
  }
});
