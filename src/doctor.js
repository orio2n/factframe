// `factframe doctor`: checks that everything factframe needs is there, and says how to fix what is not.
import { launchBrowser } from './browser.js';
import { iconNames } from './icons.js';
import { run } from './pipeline.js';
import { bundledFontFaces, FONT_FAMILIES } from './typography.js';

const MIN_NODE = [20, 11];

/** Returns [{ name, ok, detail, fix? }]. */
export async function diagnose() {
  const checks = [];
  const [major, minor] = process.versions.node.split('.').map(Number);
  const nodeOk = major > MIN_NODE[0] || (major === MIN_NODE[0] && minor >= MIN_NODE[1]);
  checks.push({ name: 'Node.js', ok: nodeOk, detail: process.versions.node, fix: nodeOk ? undefined : `Install Node.js ${MIN_NODE.join('.')} or later from https://nodejs.org.` });

  let browser = null;
  try {
    browser = await launchBrowser();
    checks.push({ name: 'Browser', ok: true, detail: `${browser.factframeLabel} ${browser.version()}` });
  } catch (err) {
    checks.push({ name: 'Browser', ok: false, detail: 'no Chromium, Chrome or Edge found', fix: 'Run "npx playwright install chromium", or install Google Chrome.' });
  }

  try {
    const missing = [];
    for (const family of Object.keys(FONT_FAMILIES)) if (!(await bundledFontFaces(family))) missing.push(family);
    checks.push({ name: 'Fonts', ok: !missing.length, detail: missing.length ? `missing: ${missing.join(', ')}` : `${Object.keys(FONT_FAMILIES).length} families bundled`, fix: missing.length ? 'Run "npm install" in the factframe folder.' : undefined });
  } catch (err) {
    checks.push({ name: 'Fonts', ok: false, detail: err.message, fix: 'Run "npm install" in the factframe folder.' });
  }

  try {
    checks.push({ name: 'Icons', ok: true, detail: `${iconNames().length.toLocaleString('en-US')} icons` });
  } catch (err) {
    checks.push({ name: 'Icons', ok: false, detail: err.message, fix: 'Reinstall factframe: the icon file is missing.' });
  }

  if (browser) {
    try {
      const started = Date.now();
      const result = await run({
        spec: {
          format: 'square',
          sources: { s: { title: 'Doctor check', document: 'Test data', data: [['k', 'v'], ['a', 42]] } },
          facts: { a: { source: 's', cell: 'B2', unit: '%' } },
          slides: [{ blocks: [{ type: 'title', title: 'factframe works' }, { type: 'big-number', fact: 'a', label: 'test figure', icon: 'check' }] }],
        },
      }, { mode: 'lint', browser });
      const problems = result.issues.filter((i) => i.level !== 'info');
      checks.push({
        name: 'Test render',
        ok: problems.length === 0,
        detail: problems.length ? problems.map((i) => i.message).join('; ') : `rendered and checked in ${((Date.now() - started) / 1000).toFixed(1)} s`,
        fix: problems.length ? 'Report this at https://github.com/orio2n/factframe/issues with the output of "factframe doctor".' : undefined,
      });
    } catch (err) {
      checks.push({ name: 'Test render', ok: false, detail: err.message.split('\n')[0], fix: 'Report this at https://github.com/orio2n/factframe/issues.' });
    } finally {
      await browser.close();
    }
  }
  return checks;
}
