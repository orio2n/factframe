// `factframe preview`: a local page that shows the slides and the linter findings,
// and refreshes itself whenever the spec, its data files or its brand kit change.
import { spawn } from 'node:child_process';
import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { compile } from './compile.js';
import { FORMATS } from './formats.js';
import { domChecks } from './lint/dom.js';
import { run } from './pipeline.js';
import { sortIssues } from './report.js';
import { escapeHtml } from './text.js';
import { TYPOGRAPHY } from './typography.js';

const json = (res, status, body) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};
const html = (res, body) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
};

/** Script added to the rendered page: runs the browser checks, reports to the preview, then fits slides to the window. */
function pageScript(staticIssues, format) {
  return `<script>
(() => {
  const domChecks = ${domChecks.toString()};
  const fit = () => {
    const room = Math.max(320, innerWidth - 64);
    document.body.style.zoom = Math.min(1, room / ${format.width});
  };
  addEventListener('message', (e) => {
    if (e.data?.type !== 'ff-show') return;
    const slide = document.querySelector('.ff-slide[data-slide="' + e.data.slide + '"]');
    const target = (e.data.block && slide?.querySelector('.ff-block[data-block="' + e.data.block + '"]')) || slide;
    if (!target) return;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.animate([{ outline: '4px solid #f2a600', outlineOffset: '6px' }, { outline: '4px solid transparent', outlineOffset: '6px' }], { duration: 1600 });
  });
  addEventListener('resize', fit);
  document.fonts.ready.then(() => {
    let dom = [];
    try { dom = domChecks({ minFontPx: ${format.minFontPx}, maxWords: ${format.maxWords} }); } catch (err) { console.error(err); }
    fit();
    parent.postMessage({ type: 'ff-issues', issues: ${JSON.stringify(staticIssues).replace(/</g, '\\u003c')}.concat(dom) }, '*');
  });
})();
</script>`;
}

function errorPage(message) {
  return `<!DOCTYPE html><html><body style="font:16px system-ui;padding:32px;color:#16181d">
<h2 style="margin:0 0 12px">The spec cannot be read</h2><pre style="white-space:pre-wrap">${escapeHtml(message)}</pre>
<script>parent.postMessage({ type: 'ff-issues', issues: [{ level: 'error', code: 'invalid-spec', message: ${JSON.stringify(message).replace(/</g, '\\u003c')} }] }, '*');</script>
</body></html>`;
}

function shellPage(specPath) {
  const options = (values, label) => values.map((v) => `<option value="${v}">${label(v)}</option>`).join('');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>factframe preview — ${escapeHtml(path.basename(specPath))}</title>
<style>
  * { box-sizing: border-box; margin: 0; }
  body { height: 100vh; display: grid; grid-template-rows: auto 1fr; grid-template-columns: 1fr minmax(260px, 30vw); font: 14px/1.4 system-ui, sans-serif; color: #16181d; background: #d8d5ce; }
  header { grid-column: 1 / -1; display: flex; align-items: center; gap: 14px; padding: 10px 16px; background: #16181d; color: #f1f0ec; }
  header b { font-size: 15px; letter-spacing: -.01em; }
  header .file { min-width: 0; color: #a4a9b4; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; direction: rtl; text-align: left; }
  header label { display: flex; align-items: center; gap: 6px; white-space: nowrap; color: #a4a9b4; }
  header .spacer { flex: 1; }
  @media (max-width: 900px) { header .file, header label > span { display: none; } }
  select, button { font: inherit; padding: 5px 8px; border-radius: 6px; border: 1px solid #3a3f4a; background: #1f2229; color: #f1f0ec; }
  button { cursor: pointer; background: #1b64be; border-color: #1b64be; font-weight: 600; white-space: nowrap; }
  button:disabled { opacity: .6; cursor: default; }
  iframe { width: 100%; height: 100%; border: 0; }
  aside { overflow: auto; padding: 16px; background: #f6f4ef; border-left: 1px solid #e1ddd3; }
  .status { margin-bottom: 12px; padding: 10px 12px; border-radius: 8px; font-weight: 650; }
  .status.ok { background: #dff5e8; color: #0b6b3a; }
  .status.bad { background: #fde4e4; color: #a11616; }
  .status.warn { background: #fff1d6; color: #7a4d00; }
  .issue { display: block; width: 100%; white-space: normal; text-align: left; margin-bottom: 8px; padding: 10px 12px; border: 1px solid #e1ddd3; border-radius: 8px; background: #fff; color: inherit; font-weight: 400; cursor: pointer; }
  .issue:hover { border-color: #1b64be; }
  .issue .where { font-size: 12px; color: #565c67; }
  .issue .hint { margin-top: 4px; font-size: 13px; color: #565c67; }
  .lvl-error .code { color: #a11616; } .lvl-warning .code { color: #7a4d00; } .lvl-info .code { color: #1b64be; }
  .code { font: 600 12px ui-monospace, monospace; }
  .files { margin-top: 12px; font-size: 13px; word-break: break-all; }
  .files li { margin-left: 18px; }
  .live { width: 8px; height: 8px; border-radius: 50%; background: #3fbf77; }
  .live.off { background: #a4a9b4; }
</style>
</head>
<body>
<header>
  <span class="live" id="live" title="Live: refreshes on every save"></span>
  <b>factframe</b>
  <span class="file">${escapeHtml(specPath)}</span>
  <span class="spacer"></span>
  <label><span>Format</span> <select id="format" title="Format"><option value="">from the spec</option>${options(Object.keys(FORMATS), (v) => v)}</select></label>
  <label><span>Typography</span> <select id="typography" title="Typography"><option value="">from the spec</option>${options(Object.keys(TYPOGRAPHY), (v) => v)}</select></label>
  <button id="export">Export PNG + PDF</button>
</header>
<main style="min-width:0"><iframe id="page" title="Slides"></iframe></main>
<aside><div id="status" class="status">Checking…</div><div id="issues"></div><div id="files"></div></aside>
<script>
  const frame = document.getElementById('page');
  const format = document.getElementById('format');
  const typography = document.getElementById('typography');
  const params = () => new URLSearchParams({ format: format.value, typography: typography.value }).toString();
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  let scroll = 0;
  const load = () => {
    try { scroll = frame.contentWindow.scrollY || scroll; } catch {}
    frame.src = '/page?' + params();
  };
  frame.addEventListener('load', () => { try { frame.contentWindow.scrollTo(0, scroll); } catch {} });
  format.onchange = typography.onchange = load;
  addEventListener('message', (e) => {
    if (e.data?.type !== 'ff-issues') return;
    const order = { error: 0, warning: 1, info: 2 };
    const list = e.data.issues.sort((a, b) => order[a.level] - order[b.level] || (a.slide ?? 0) - (b.slide ?? 0));
    const count = (l) => list.filter((i) => i.level === l).length;
    const errors = count('error'), warnings = count('warning');
    const status = document.getElementById('status');
    status.className = 'status ' + (errors ? 'bad' : warnings ? 'warn' : 'ok');
    status.textContent = errors ? errors + ' error' + (errors > 1 ? 's' : '') + ': export blocked'
      : warnings ? warnings + ' warning' + (warnings > 1 ? 's' : '') : 'No problems found';
    document.getElementById('issues').innerHTML = list.map((i, n) =>
      '<button class="issue lvl-' + i.level + '" data-n="' + n + '"><div class="where"><span class="code">' + esc(i.code) + '</span> '
      + esc([i.slide ? 'slide ' + i.slide : '', i.block ? 'block ' + i.block + (i.type ? ' (' + i.type + ')' : '') : '', !i.slide && i.path ? i.path : ''].filter(Boolean).join(' · '))
      + '</div><div>' + esc(i.message) + '</div>' + (i.hint ? '<div class="hint">→ ' + esc(i.hint) + '</div>' : '') + '</button>').join('');
    document.querySelectorAll('.issue').forEach((b) => b.onclick = () => {
      const i = list[b.dataset.n];
      if (i.slide) frame.contentWindow.postMessage({ type: 'ff-show', slide: i.slide, block: i.block }, '*');
    });
  });
  const live = document.getElementById('live');
  const events = new EventSource('/events');
  events.addEventListener('change', load);
  events.onopen = () => live.classList.remove('off');
  events.onerror = () => live.classList.add('off');
  document.getElementById('export').onclick = async (e) => {
    const button = e.target;
    button.disabled = true; button.textContent = 'Exporting…';
    const res = await fetch('/export?' + params(), { method: 'POST' }).then((r) => r.json()).catch((err) => ({ error: err.message }));
    button.disabled = false; button.textContent = 'Export PNG + PDF';
    document.getElementById('files').innerHTML = res.error ? '<p class="status bad">' + esc(res.error) + '</p>'
      : res.files.length ? '<b>Exported</b><ul>' + res.files.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>'
      : '<p class="status bad">Export cancelled: fix the errors first.</p>';
  };
  load();
</script>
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

/**
 * Serve the live preview of a spec on 127.0.0.1. Returns { url, close }.
 * options: port (default 4321, the next free one is used), open (open the browser), format, typography.
 */
export async function startPreview(specFile, options = {}) {
  const specPath = path.resolve(specFile);
  const base = path.dirname(specPath);
  const clients = new Set();
  let watchers = [];
  let timer = null;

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

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const choice = {
      format: url.searchParams.get('format') || options.format,
      typography: url.searchParams.get('typography') || options.typography,
    };
    try {
      if (url.pathname === '/') return html(res, shellPage(specPath));
      if (url.pathname === '/page') {
        try {
          const compiled = await compile(specPath, choice);
          return html(res, compiled.html.replace('</body>', `${pageScript(sortIssues(compiled.issues.list), compiled.format)}\n</body>`));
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
      if (url.pathname === '/export' && req.method === 'POST') {
        const result = await run(specPath, { mode: 'render', ...choice, png: true, pdf: true, html: false });
        return json(res, 200, { ok: result.ok, files: result.files.map((f) => path.relative(base, f)) });
      }
      res.writeHead(404);
      return res.end();
    } catch (err) {
      return json(res, 500, { error: err.message });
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
  await rewatch();
  const url = `http://127.0.0.1:${port}/`;
  if (options.open) openInBrowser(url);

  return {
    url,
    async close() {
      clearTimeout(timer);
      for (const w of watchers) w.close();
      for (const res of clients) res.end();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
