// `factframe preview`: the studio. A local page that shows the slides and the linter findings,
// refreshes whenever the spec, its data files or its brand kit change, and edits the spec:
// texts in place on the slides, blocks and slides from the side panels, figures picked from the tables.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeBlocks } from './blocks/index.js';
import { compile } from './compile.js';
import { FORMATS } from './formats.js';
import { searchIcons } from './icons.js';
import { domChecks } from './lint/dom.js';
import { run } from './pipeline.js';
import { sortIssues } from './report.js';
import { specSchema } from './schema.js';
import { SourceRegistry } from './sources.js';
import { SpecEditor } from './studio/edit.js';
import { escapeHtml } from './text.js';
import { TYPOGRAPHY } from './typography.js';

const STUDIO = path.join(path.dirname(fileURLToPath(import.meta.url)), 'studio');
const MAX_BODY = 2 * 1024 * 1024;

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
const html = (res, body) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
};

/**
 * Script added to the rendered page (inside the studio's frame): runs the browser checks, fits slides
 * to the window, reports clicks on blocks, and edits texts in place on double-click.
 */
function frameScript(staticIssues, format) {
  return `<style>
  .ff-block { cursor: pointer; }
  .ff-block:hover { outline: 2px dashed rgba(27, 100, 190, .55); outline-offset: 6px; }
  .ff-block.ff-sel { outline: 3px solid #f2a600; outline-offset: 6px; }
  [data-prop]:hover { background: rgba(242, 166, 0, .14); cursor: text; }
  [data-prop][contenteditable] { outline: 2px solid #f2a600; outline-offset: 4px; background: rgba(242, 166, 0, .12); white-space: pre-wrap; cursor: text; }
</style>
<script>
(() => {
  const domChecks = ${domChecks.toString()};
  // One whole slide fits in the window; scroll for the next ones.
  const fit = () => {
    const zoom = Math.min(1, Math.max(320, innerWidth - 64) / ${format.width}, Math.max(240, innerHeight - 64) / ${format.height});
    document.body.style.zoom = zoom;
    document.body.style.gap = '24px';
    document.body.style.padding = '24px';
  };
  const where = (el) => {
    const slide = el.closest('.ff-slide');
    const block = el.closest('.ff-block');
    return { slide: slide ? Number(slide.dataset.slide) : null, block: block ? Number(block.dataset.block) : null };
  };
  const send = (message) => parent.postMessage(message, '*');
  let editing = null;

  addEventListener('click', (e) => {
    if (editing) return;
    const at = where(e.target);
    if (at.slide) send({ type: 'ff-pick', ...at });
  });
  addEventListener('dblclick', (e) => {
    const el = e.target.closest('[data-prop]');
    if (!el || editing) return;
    e.preventDefault();
    editing = { el, before: el.innerHTML, ...where(el), prop: el.dataset.prop };
    send({ type: 'ff-edit-start', slide: editing.slide, block: editing.block, prop: editing.prop });
  });
  const finish = (save) => {
    if (!editing) return;
    const { el, before, slide, block, prop } = editing;
    editing = null;
    el.removeAttribute('contenteditable');
    if (save) send({ type: 'ff-edit-commit', slide, block, prop, value: el.innerText.replace(/\\n+$/, '') });
    else el.innerHTML = before;
  };
  addEventListener('keydown', (e) => {
    if (!editing) return;
    if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); finish(true); }
  });
  addEventListener('focusout', (e) => { if (editing && e.target === editing.el) finish(true); });

  addEventListener('message', (e) => {
    const m = e.data ?? {};
    if (m.type === 'ff-edit-value' && editing) {
      const el = editing.el;
      if (m.value != null) el.textContent = m.value;
      el.setAttribute('contenteditable', 'plaintext-only');
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      getSelection().removeAllRanges();
      getSelection().addRange(range);
    }
    if (m.type === 'ff-select') {
      document.querySelectorAll('.ff-sel').forEach((b) => b.classList.remove('ff-sel'));
      const slide = document.querySelector('.ff-slide[data-slide="' + m.slide + '"]');
      const block = m.block && slide?.querySelector('.ff-block[data-block="' + m.block + '"]');
      if (block) block.classList.add('ff-sel');
      const target = block || slide;
      if (target && m.scroll) target.scrollIntoView({ behavior: m.smooth ? 'smooth' : 'auto', block: block ? 'center' : 'start' });
    }
  });
  addEventListener('resize', fit);
  document.fonts.ready.then(() => {
    let dom = [];
    try { dom = domChecks({ minFontPx: ${format.minFontPx}, maxWords: ${format.maxWords} }); } catch (err) { console.error(err); }
    fit();
    send({ type: 'ff-issues', issues: ${JSON.stringify(staticIssues).replace(/</g, '\\u003c')}.concat(dom) });
  });
})();
</script>`;
}

function errorPage(message) {
  return `<!DOCTYPE html><html><body style="font:16px system-ui;padding:32px;color:#16181d">
<h2 style="margin:0 0 12px">The spec cannot be read</h2>
<p style="max-width:60em">${escapeHtml(message.split('\n\n')[0])}</p>
${message.includes('\n\n') ? `<pre style="white-space:pre;overflow:auto;font-size:14px;line-height:1.5;padding:12px;background:#fff;border-radius:8px">${escapeHtml(message.split('\n\n').slice(1).join('\n\n'))}</pre>` : ''}
<p style="color:#565c67">Fix the file and save: the preview comes back on its own.</p>
<script>parent.postMessage({ type: 'ff-issues', issues: [{ level: 'error', code: 'invalid-spec', message: ${JSON.stringify(message.split('\n\n')[0]).replace(/</g, '\\u003c')} }] }, '*');</script>
</body></html>`;
}

/** The spec's path as shown in the page: relative to the current folder, or its last two parts. */
function shortPath(specPath) {
  const rel = path.relative(process.cwd(), specPath);
  if (!rel.startsWith('..') && !path.isAbsolute(rel)) return rel;
  return `…${path.sep}${path.basename(path.dirname(specPath))}${path.sep}${path.basename(specPath)}`;
}

function shellPage(specPath, token) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="ff-token" content="${token}">
<title>factframe studio — ${escapeHtml(path.basename(specPath))}</title>
<link rel="stylesheet" href="/studio/app.css">
</head>
<body>
<header>
  <span class="live" id="live" title="Live: refreshes on every save"></span>
  <b>factframe</b>
  <span class="file" title="${escapeHtml(shortPath(specPath))}">${escapeHtml(shortPath(specPath))}</span>
  <button class="ghost" id="undo" title="Undo (Ctrl+Z)" disabled>↶ Undo</button>
  <button class="ghost" id="redo" title="Redo (Ctrl+Y)" disabled>↷ Redo</button>
  <span class="spacer"></span>
  <span id="pill" class="pill">Checking…</span>
  <button id="export">Export PNG + PDF</button>
</header>
<nav id="slides" aria-label="Slides"></nav>
<main><iframe id="page" title="Slides"></iframe><div id="toast" role="status"></div></main>
<aside>
  <div class="tabs" role="tablist">
    <button role="tab" data-tab="edit">Edit</button>
    <button role="tab" data-tab="figures">Figures</button>
    <button role="tab" data-tab="design">Design</button>
    <button role="tab" data-tab="checks">Checks</button>
  </div>
  <div id="panel"></div>
</aside>
<script type="module" src="/studio/app.js"></script>
</body>
</html>`;
}

/** Folders to watch: the spec's folder (recursively), and the folders of local files it cites outside it. */
async function foldersToWatch(specPath) {
  const base = path.dirname(specPath);
  const folders = new Set([base]);
  try {
    const spec = JSON.parse(await readFile(specPath, 'utf8'));
    const files = Object.values(spec.sources ?? {}).map((s) => s?.file).filter((f) => f && !/^https?:\/\//i.test(f));
    if (typeof spec.brand === 'string' && spec.brand.endsWith('.json')) files.push(spec.brand);
    for (const f of files) {
      const dir = path.dirname(path.resolve(base, f));
      if (path.relative(base, dir).startsWith('..')) folders.add(dir);
    }
  } catch {
    // An unreadable spec is reported on the page; keep watching its folder.
  }
  return [...folders];
}

function openInBrowser(url) {
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '""', url]]
    : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  spawn(cmd, args, { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('Request too large.');
    chunks.push(chunk);
  }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

/**
 * Serve the studio of a spec on 127.0.0.1. Returns { url, token, close }.
 * options: port (default 4321, the next free one is used), open (open the browser), format, typography.
 */
export async function startPreview(specFile, options = {}) {
  const specPath = path.resolve(specFile);
  const base = path.dirname(specPath);
  const editor = new SpecEditor(specPath);
  // Edits need this token: another web page open in the same browser cannot read it, so it cannot edit files.
  const token = randomUUID();
  const clients = new Set();
  let watchers = [];
  let timer = null;
  let origins = [];

  const notify = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      for (const res of clients) res.write(`event: change\ndata: ${Date.now()}\n\n`);
      await rewatch();
    }, 120);
  };
  const rewatch = async () => {
    for (const w of watchers) w.close();
    watchers = (await foldersToWatch(specPath)).map((dir) => watch(dir, { recursive: dir === base }, (event, file) => {
      if (file && /(^|[\\/])(out|node_modules|\.git)([\\/]|$)/.test(String(file))) return;
      notify();
    }));
  };

  const state = async () => {
    const result = { file: shortPath(specPath), history: editor.history };
    try {
      result.spec = (await editor.read()).spec;
    } catch (err) {
      result.error = err.message;
    }
    return result;
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const choice = {
      format: url.searchParams.get('format') || options.format,
      typography: url.searchParams.get('typography') || options.typography,
    };
    try {
      if (req.method === 'POST') {
        const sameOrigin = !req.headers.origin || origins.includes(req.headers.origin);
        if (req.headers['x-factframe-token'] !== token || !sameOrigin) return json(res, 403, { error: 'Not allowed.' });
      }
      if (url.pathname === '/') return html(res, shellPage(specPath, token));
      if (url.pathname === '/studio/app.js' || url.pathname === '/studio/app.css') {
        const file = path.join(STUDIO, path.basename(url.pathname));
        res.writeHead(200, { 'content-type': file.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css; charset=utf-8', 'cache-control': 'no-store' });
        return res.end(await readFile(file));
      }
      if (url.pathname === '/page') {
        try {
          const compiled = await compile(specPath, { ...choice, editable: true });
          return html(res, compiled.html.replace('</body>', `${frameScript(sortIssues(compiled.issues.list), compiled.format)}\n</body>`));
        } catch (err) {
          return html(res, errorPage(err.message));
        }
      }
      if (url.pathname === '/events') {
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
        res.write(': connected\n\n');
        clients.add(res);
        req.on('close', () => clients.delete(res));
        return undefined;
      }
      if (url.pathname === '/api/state') {
        return json(res, 200, {
          ...await state(),
          schema: specSchema(),
          blocks: describeBlocks(),
          formats: Object.fromEntries(Object.entries(FORMATS).map(([k, f]) => [k, f.label])),
          typography: Object.fromEntries(Object.entries(TYPOGRAPHY).map(([k, t]) => [k, `${t.heading} / ${t.body} — ${t.usage}`])),
        });
      }
      if (url.pathname === '/api/facts') {
        try {
          const compiled = await compile(specPath);
          const slides = new Map(compiled.factsUsed.map((f) => [f.id, f.slides]));
          const facts = compiled.factsDeclared.map((f) => ({
            id: f.id, display: f.ok ? f.display : null, provenance: f.provenance, ok: f.ok, slides: slides.get(f.id) ?? [],
          }));
          return json(res, 200, { facts });
        } catch (err) {
          return json(res, 200, { facts: [], error: err.message });
        }
      }
      if (url.pathname === '/api/table') {
        const { spec } = await editor.read();
        const id = url.searchParams.get('source');
        const registry = await new SourceRegistry({ [id]: spec.sources?.[id] }, base).load();
        return json(res, 200, registry.rows(id, { sheet: url.searchParams.get('sheet') || undefined }));
      }
      if (url.pathname === '/api/icons') return json(res, 200, { icons: searchIcons(url.searchParams.get('q') ?? '', 24) });
      if (req.method === 'POST' && url.pathname === '/api/ops') {
        const { ops } = await body(req);
        const spec = await editor.apply(ops);
        notify();
        return json(res, 200, { spec, history: editor.history });
      }
      if (req.method === 'POST' && (url.pathname === '/api/undo' || url.pathname === '/api/redo')) {
        const spec = url.pathname === '/api/undo' ? await editor.undo() : await editor.redo();
        notify();
        return json(res, 200, { spec, history: editor.history });
      }
      if (req.method === 'POST' && url.pathname === '/export') {
        const result = await run(specPath, { mode: 'render', ...choice, png: true, pdf: true, html: false });
        return json(res, 200, { ok: result.ok, files: result.files.map((f) => path.relative(base, f)) });
      }
      res.writeHead(404);
      return res.end();
    } catch (err) {
      return json(res, 400, { error: err.message });
    }
  });

  const port = await new Promise((resolve, reject) => {
    let tryPort = options.port ?? 4321;
    const last = tryPort + 20;
    server.on('error', (err) => {
      if (err.code === 'EADDRINUSE' && tryPort < last && options.port !== 0) server.listen(++tryPort, '127.0.0.1');
      else reject(err);
    });
    server.on('listening', () => resolve(server.address().port));
    server.listen(tryPort, '127.0.0.1');
  });
  origins = [`http://127.0.0.1:${port}`, `http://localhost:${port}`];
  await rewatch();
  const url = `${origins[0]}/`;
  if (options.open) openInBrowser(url);

  return {
    url,
    token,
    async close() {
      clearTimeout(timer);
      for (const w of watchers) w.close();
      for (const res of clients) res.end();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
