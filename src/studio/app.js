// factframe studio: the editor around the live preview. Every change is an operation sent to the
// preview server, which writes the spec file; the slides then refresh from the file like any other save.

const token = document.querySelector('meta[name="ff-token"]').content;
const $ = (selector, root = document) => root.querySelector(selector);

/** Build an element: h('div', { class: 'x', onclick }, 'text', child). */
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = Boolean(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

const api = {
  get: (url) => fetch(url).then((r) => r.json()),
  async post(url, body) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-factframe-token': token },
      body: JSON.stringify(body ?? {}),
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error ?? res.statusText);
    return data;
  },
};

const state = {
  spec: null, error: null, schema: null, blocks: [], formats: {}, typography: {}, history: { undo: 0, redo: 0 },
  sel: { slide: 1, block: null }, tab: 'edit', issues: [], facts: [], open: new Set(), armed: null, table: null,
  pending: null, // an inline form waiting for an id: { kind: 'fact' | 'source' | 'cell', … }
};

const ID = /^[A-Za-z_][\w]*$/;
const slug = (text) => String(text).toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 32);

// ——— helpers ———

const getAt = (obj, path) => path.reduce((node, key) => (node == null ? undefined : node[key]), obj);
const propPath = (prop) => prop.split('.').map((p) => (/^\d+$/.test(p) ? Number(p) : p));
const slidePath = (s) => ['slides', s - 1];
const blockPath = (s, b) => ['slides', s - 1, 'blocks', b - 1];
const plain = (text) => String(text ?? '').replace(/\*\*/g, '').replace(/\{\{\s*([\w.:-]+)\s*\}\}/g, '[$1]');
const factIds = () => Object.keys(state.spec?.facts ?? {});
const label = (name) => name.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
const debounce = (fn, ms) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
};

let toastTimer;
function toast(message, bad = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = `show${bad ? ' bad' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, bad ? 5000 : 2200);
}

// ——— editing ———

async function edit(ops, { rebuild = true, message } = {}) {
  try {
    const res = await api.post('/api/ops', { ops });
    state.spec = res.spec;
    state.history = res.history;
    renderHistory();
    renderNav();
    if (rebuild) renderPanel();
    if (message) toast(message);
    return true;
  } catch (err) {
    toast(err.message, true);
    return false;
  }
}

/** Set a value, or delete it when it is emptied and not required. */
function setValue(path, value, required, options) {
  const empty = value === '' || value == null || (Array.isArray(value) && !value.length);
  if (empty && !required) return getAt(state.spec, path) === undefined ? null : edit([{ op: 'delete', path }], options);
  return edit([{ op: 'set', path, value }], options);
}

async function history(direction) {
  try {
    const res = await api.post(`/api/${direction}`);
    state.spec = res.spec;
    state.history = res.history;
    clampSelection();
    renderAll();
    toast(direction === 'undo' ? 'Undone' : 'Redone');
  } catch (err) {
    toast(err.message, true);
  }
}

function clampSelection() {
  const slides = state.spec?.slides ?? [];
  if (!slides.length) {
    state.sel = { slide: 1, block: null };
    return;
  }
  state.sel.slide = Math.min(Math.max(1, state.sel.slide), slides.length);
  const blocks = slides[state.sel.slide - 1]?.blocks ?? [];
  if (state.sel.block && state.sel.block > blocks.length) state.sel.block = null;
}

// ——— the frame with the slides ———

const frame = $('#page');
let scroll = 0;
function reloadFrame() {
  try { scroll = frame.contentWindow.scrollY; } catch { /* first load */ }
  frame.src = `/page?${Date.now()}`;
}
frame.addEventListener('load', () => {
  try { frame.contentWindow.scrollTo(0, scroll); } catch { /* error page */ }
  highlight(false);
});
function highlight(scrollTo, smooth = true) {
  frame.contentWindow?.postMessage({ type: 'ff-select', slide: state.sel.slide, block: state.sel.block, scroll: scrollTo, smooth }, '*');
}
function select(sel, scrollTo = false) {
  state.sel = { slide: sel.slide, block: sel.block ?? null };
  clampSelection();
  renderNav();
  if (state.tab !== 'edit') setTab('edit');
  else renderPanel();
  highlight(scrollTo);
}

addEventListener('message', (e) => {
  const m = e.data ?? {};
  if (m.type === 'ff-issues') {
    state.issues = m.issues;
    renderPill();
    if (state.tab === 'checks') renderPanel();
  }
  if (m.type === 'ff-pick') select(m);
  if (m.type === 'ff-edit-start') {
    const value = getAt(state.spec, [...blockPath(m.slide, m.block), ...propPath(m.prop)]);
    frame.contentWindow.postMessage({ type: 'ff-edit-value', value: typeof value === 'string' ? value : null }, '*');
  }
  if (m.type === 'ff-edit-commit') {
    const path = [...blockPath(m.slide, m.block), ...propPath(m.prop)];
    if (m.value === getAt(state.spec, path)) return;
    state.sel = { slide: m.slide, block: m.block };
    setValue(path, m.value, false, { message: 'Saved' });
  }
});

// ——— header ———

function renderHistory() {
  $('#undo').disabled = !state.history.undo;
  $('#redo').disabled = !state.history.redo;
}
$('#undo').onclick = () => history('undo');
$('#redo').onclick = () => history('redo');
addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? '')) return;
  if (e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); history('undo'); }
  if (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) { e.preventDefault(); history('redo'); }
});

function renderPill() {
  const count = (level) => state.issues.filter((i) => i.level === level).length;
  const errors = count('error');
  const warnings = count('warning');
  const pill = $('#pill');
  pill.className = `pill ${errors ? 'bad' : warnings ? 'warn' : 'ok'}`;
  pill.textContent = errors ? `${errors} error${errors > 1 ? 's' : ''}` : warnings ? `${warnings} warning${warnings > 1 ? 's' : ''}` : 'All checks pass';
}
$('#pill').onclick = () => setTab('checks');

$('#export').onclick = async (e) => {
  const button = e.target;
  button.disabled = true;
  button.textContent = 'Exporting…';
  try {
    const res = await api.post('/export');
    toast(res.files.length ? `Exported ${res.files.length} files to ${res.files[0].split(/[\\/]/)[0]}/` : 'Export cancelled: fix the errors first.', !res.files.length);
  } catch (err) {
    toast(err.message, true);
  }
  button.disabled = false;
  button.textContent = 'Export PNG + PDF';
};

// ——— slides ———

function slideLabel(slide) {
  for (const b of slide?.blocks ?? []) {
    const text = b.title ?? b.text ?? b.label;
    if (typeof text === 'string' && text.trim()) return plain(text);
  }
  return (slide?.blocks ?? []).map((b) => b.type).join(', ') || 'Empty slide';
}

function renderNav() {
  const nav = $('#slides');
  nav.replaceChildren(h('h3', {}, 'Slides'));
  const slides = state.spec?.slides ?? [];
  slides.forEach((slide, i) => {
    const n = i + 1;
    const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
    nav.append(h('div', { class: `slide-item${state.sel.slide === n ? ' on' : ''}`, onclick: () => select({ slide: n }, true), title: slideLabel(slide) },
      h('span', { class: `num ${slide.tone ?? state.spec.tone ?? ''}` }, n),
      h('span', { class: 'label' }, slideLabel(slide)),
      h('span', { class: 'tools' },
        h('button', { class: 'icon', title: 'Move up', disabled: i === 0, onclick: stop(() => { state.sel.slide = n - 1; edit([{ op: 'move', path: ['slides'], from: i, to: i - 1 }]); }) }, '↑'),
        h('button', { class: 'icon', title: 'Move down', disabled: i === slides.length - 1, onclick: stop(() => { state.sel.slide = n + 1; edit([{ op: 'move', path: ['slides'], from: i, to: i + 1 }]); }) }, '↓'),
        h('button', { class: 'icon', title: 'Duplicate', onclick: stop(() => { state.sel = { slide: n + 1, block: null }; edit([{ op: 'duplicate', path: ['slides'], index: i }], { message: 'Slide duplicated' }); }) }, '⧉'),
        h('button', { class: 'icon', title: 'Delete', disabled: slides.length === 1, onclick: stop(() => { state.sel = { slide: Math.max(1, n - 1), block: null }; edit([{ op: 'delete', path: ['slides', i] }], { message: `Slide ${n} deleted. Ctrl+Z to undo.` }); }) }, '✕'))));
  });
  nav.append(h('button', {
    class: 'soft',
    style: 'width:100%;margin-top:4px',
    onclick: () => {
      const at = Math.min(state.sel.slide, slides.length);
      state.sel = { slide: at + 1, block: 1 };
      edit([{ op: 'insert', path: ['slides'], index: at, value: { blocks: [{ type: 'title', size: 'm', kicker: 'Section', title: 'A title that states the message' }] } }], { message: 'Slide added' });
    },
  }, '+ Add slide'));
}

// ——— forms generated from the JSON Schema ———

const resolve = (schema) => {
  let s = schema;
  while (s?.$ref) s = state.schema.definitions[s.$ref.replace('#/definitions/', '')];
  return s ?? {};
};
const isFactRef = (schema) => schema?.$ref === '#/definitions/factRef';
const isIcon = (schema) => schema?.$ref === '#/definitions/icon';
const LONG = new Set(['title', 'text', 'subtitle', 'context', 'note', 'notes', 'comment', 'description', 'label']);

function blockSchema(type) {
  const blocks = state.schema.properties.slides.items.properties.blocks.items;
  return blocks.allOf.find((rule) => rule.if.properties.type.const === type)?.then;
}

/** A default value for a new item of a list, from its schema. */
function blank(schema) {
  const s = resolve(schema);
  if (s.anyOf) return blank(s.anyOf.find((o) => resolve(o).type === 'string') ?? s.anyOf[0]);
  if (s.type === 'object') {
    const out = {};
    for (const key of s.required ?? []) {
      const p = s.properties[key];
      out[key] = isFactRef(p) ? factIds()[0] ?? '' : resolve(p).type === 'string' ? 'New' : resolve(p).enum?.[0] ?? '';
    }
    return out;
  }
  return s.type === 'number' ? 0 : s.type === 'boolean' ? false : 'New';
}

function textControl(name, value, path, required) {
  const long = LONG.has(name) && (value ?? '').length > 28;
  const save = debounce((v) => setValue(path, v, required, { rebuild: false }), 450);
  const attrs = { value: value ?? '', oninput: (e) => save(e.target.value), placeholder: required ? 'Required' : '' };
  return long ? h('textarea', attrs) : h('input', { type: 'text', ...attrs });
}

function selectControl(values, value, path, required, describe = () => '') {
  // Options keep their type: a menu of numbers saves numbers.
  const typed = (text) => values.find((v) => String(v) === text) ?? text;
  return h('select', { onchange: (e) => setValue(path, typed(e.target.value), required) },
    required ? null : h('option', { value: '' }, '—'),
    values.map((v) => h('option', { value: v, selected: v === value }, `${v}${describe(v) ? ` · ${describe(v)}` : ''}`)));
}

function factControl(value, path, required) {
  if (value && typeof value === 'object') return jsonControl(value, path, required);
  const shown = new Map(state.facts.map((f) => [f.id, f.display]));
  return h('div', { class: 'row' },
    h('select', { class: 'grow', onchange: (e) => setValue(path, e.target.value, required) },
      required ? null : h('option', { value: '' }, '—'),
      factIds().map((id) => h('option', { value: id, selected: id === value }, `${id}${shown.get(id) ? ` · ${shown.get(id)}` : ''}`))),
    h('button', { class: 'soft', title: 'Add a figure', onclick: () => setTab('figures') }, 'Figures…'));
}

function iconControl(value, path) {
  const id = `icons-${Math.random().toString(36).slice(2)}`;
  const list = h('datalist', { id });
  const search = debounce(async (q) => {
    const { icons } = await api.get(`/api/icons?q=${encodeURIComponent(q)}`);
    list.replaceChildren(...icons.map((i) => h('option', { value: i.name }, i.tags.slice(0, 4).join(', '))));
  }, 200);
  const input = h('input', {
    type: 'text', list: id, value: value ?? '', placeholder: 'Type a word: team, money, growth…',
    oninput: (e) => search(e.target.value),
    onchange: (e) => setValue(path, e.target.value.trim(), false),
  });
  return h('div', {}, input, list);
}

function jsonControl(value, path, required) {
  return h('textarea', {
    value: JSON.stringify(value ?? null, null, 2),
    style: 'font-family: ui-monospace, monospace; font-size: 12px',
    onchange: (e) => {
      try {
        setValue(path, JSON.parse(e.target.value), required);
      } catch {
        toast('Not valid JSON.', true);
      }
    },
  });
}

function listControl(itemSchema, value, path) {
  const items = Array.isArray(value) ? value : [];
  const wrap = h('div', {});
  items.forEach((item, i) => {
    const itemPath = [...path, i];
    const s = resolve(itemSchema);
    const objectSchema = s.type === 'object' ? s : (s.anyOf ?? []).map(resolve).find((o) => o.type === 'object');
    const body = item && typeof item === 'object' && objectSchema
      ? fields(objectSchema, item, itemPath)
      : h('div', { class: 'field' }, textControl('text', item, itemPath, true),
        objectSchema ? h('button', { class: 'icon', onclick: () => edit([{ op: 'set', path: itemPath, value: { text: item ?? '' } }]) }, '+ icon') : null);
    wrap.append(h('div', { class: 'list-item' },
      h('div', { class: 'item-tools' },
        h('button', { class: 'icon', title: 'Move up', disabled: i === 0, onclick: () => edit([{ op: 'move', path, from: i, to: i - 1 }]) }, '↑'),
        h('button', { class: 'icon', title: 'Move down', disabled: i === items.length - 1, onclick: () => edit([{ op: 'move', path, from: i, to: i + 1 }]) }, '↓'),
        h('button', { class: 'icon', title: 'Remove', onclick: () => edit([{ op: 'delete', path: itemPath }]) }, '✕')),
      body));
  });
  wrap.append(h('button', {
    class: 'soft',
    onclick: () => edit(items.length ? [{ op: 'insert', path, value: blank(itemSchema) }] : [{ op: 'set', path, value: [blank(itemSchema)] }]),
  }, '+ Add'));
  return wrap;
}

function control(name, schema, value, path, required) {
  const s = resolve(schema);
  if (s.const) return h('code', {}, s.const);
  if (isFactRef(schema)) return factControl(value, path, required);
  if (isIcon(schema)) return iconControl(value, path);
  if (s.anyOf) {
    const options = s.anyOf.map(resolve);
    const withEnum = options.find((o) => o.enum);
    if (withEnum && (value == null || typeof value === 'string') && withEnum.enum.length < 60) {
      return selectControl(withEnum.enum, value, path, required, name === 'typography' ? (v) => state.typography[v]?.split(' — ')[0] : undefined);
    }
    if (options.some((o) => o.type === 'string') && (value == null || typeof value === 'string')) return textControl(name, value, path, required);
    const object = options.find((o) => o.type === 'object' && o.properties);
    if (object && value && typeof value === 'object' && !Array.isArray(value)) return h('div', { class: 'group' }, fields(object, value, path));
    return jsonControl(value, path, required);
  }
  if (s.enum) return selectControl(s.enum, value, path, required, name === 'format' ? (v) => state.formats[v] : undefined);
  const type = Array.isArray(s.type) ? s.type[0] : s.type;
  // Ids of sources are chosen from the sources of the spec.
  if (type === 'string' && name === 'source' && path[0] !== 'sources') {
    const ids = Object.keys(state.spec.sources ?? {});
    return selectControl(ids.includes(value) || !value ? ids : [value, ...ids], value, path, required, (id) => state.spec.sources?.[id]?.short ?? '');
  }
  if (type === 'string') return textControl(name, value, path, required);
  if (type === 'number' || type === 'integer') {
    const save = debounce((v) => setValue(path, v === '' ? '' : Number(v), required, { rebuild: false }), 450);
    return h('input', { type: 'number', value: value ?? '', step: type === 'integer' ? 1 : 'any', oninput: (e) => save(e.target.value) });
  }
  if (type === 'boolean') return h('input', { type: 'checkbox', checked: (value ?? s.default) === true, onchange: (e) => setValue(path, e.target.checked, required) });
  if (type === 'array') return listControl(s.items ?? { type: 'string' }, value, path);
  if (type === 'object' && s.properties) {
    if (value == null) return h('button', { class: 'soft', onclick: () => edit([{ op: 'set', path, value: blank(s) }]) }, `+ Add ${name}`);
    return h('div', { class: 'group' }, fields(s, value, path));
  }
  return jsonControl(value, path, required);
}

function fields(schema, value, path, skip = []) {
  const s = resolve(schema);
  const out = document.createDocumentFragment();
  for (const [name, prop] of Object.entries(s.properties ?? {})) {
    if (skip.includes(name)) continue;
    const required = (s.required ?? []).includes(name);
    const p = resolve(prop);
    out.append(h('div', { class: 'field' },
      h('label', {}, label(name), required ? h('span', { class: 'req' }, ' *') : null),
      control(name, prop, value?.[name], [...path, name], required),
      // Multi-line descriptions list the options, which the menu already describes.
      (prop.description ?? p.description) && !p.const && !(prop.description ?? p.description).includes('\n')
        ? h('div', { class: 'desc' }, prop.description ?? p.description) : null));
  }
  return out;
}

// ——— panels ———

function setTab(tab) {
  state.tab = tab;
  document.querySelectorAll('.tabs button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
  if (tab === 'figures') loadFacts();
  renderPanel();
}
document.querySelectorAll('.tabs button').forEach((b) => { b.onclick = () => setTab(b.dataset.tab); });

function renderPanel() {
  const panel = $('#panel');
  if (state.error) {
    panel.replaceChildren(h('div', { class: 'status bad' }, state.error));
    return;
  }
  if (!state.spec) return;
  const render = { edit: editPanel, figures: figuresPanel, design: designPanel, checks: checksPanel }[state.tab];
  panel.replaceChildren(render());
}

const SKELETONS = {
  title: () => ({ type: 'title', size: 'm', title: 'A title that states the message' }),
  text: () => ({ type: 'text', text: 'Write your text. Show a figure with {{id}}.' }),
  callout: () => ({ type: 'callout', label: 'Key takeaway', text: 'The sentence to remember.' }),
  'big-number': (f) => ({ type: 'big-number', fact: f[0] }),
  'stat-grid': (f) => ({ type: 'stat-grid', items: f.slice(0, 2).map((fact) => ({ fact })) }),
  pictogram: (f) => ({ type: 'pictogram', fact: f[0] }),
  'bar-chart': (f) => ({ type: 'bar-chart', title: 'What is measured, in which unit', items: f.slice(0, 3).map((fact) => ({ label: fact, fact })) }),
  'line-chart': (f) => ({ type: 'line-chart', title: 'What is measured, in which unit', items: f.slice(0, 3).map((fact) => ({ label: fact, fact })) }),
  donut: (f) => ({ type: 'donut', title: 'The parts of the whole', items: f.slice(0, 3).map((fact) => ({ label: fact, fact })) }),
  table: (f) => ({ type: 'table', title: 'What the table shows, in which unit', labels: f.slice(0, 3), columns: [{ label: 'Value', facts: f.slice(0, 3) }] }),
  ranking: (f) => ({ type: 'ranking', title: 'What is ranked, in which unit', items: f.slice(0, 3).map((fact) => ({ label: fact, fact })) }),
  comparison: (f) => ({ type: 'comparison', left: { title: 'Before', fact: f[0] }, right: { title: 'After', fact: f[1] ?? f[0] } }),
  steps: () => ({ type: 'steps', items: [{ title: 'First step' }, { title: 'Second step' }, { title: 'Third step' }] }),
  timeline: () => ({ type: 'timeline', items: [{ date: '2024', title: 'First milestone' }, { date: '2026', title: 'Second milestone' }] }),
  quote: () => ({ type: 'quote', text: 'A quotation, word for word.', author: 'Name' }),
  sources: () => ({ type: 'sources' }),
};
const NEEDS_FACTS = new Set(['big-number', 'stat-grid', 'pictogram', 'bar-chart', 'line-chart', 'donut', 'table', 'ranking', 'comparison']);

function editPanel() {
  const { slide: s, block: b } = state.sel;
  const slide = state.spec.slides?.[s - 1];
  if (!slide) return h('div', { class: 'empty' }, 'No slide yet: add one in the list on the left.');
  if (!b) {
    const blocks = slide.blocks ?? [];
    const type = h('select', { class: 'inp grow' }, state.blocks.map((d) => h('option', { value: d.type, title: d.description }, d.type)));
    return h('div', {},
      h('h3', {}, `Slide ${s}`),
      h('p', { class: 'hint', style: 'margin-bottom:10px' }, 'Click a block on the slide to edit it. Double-click a text to change it in place.'),
      h('div', { class: 'card block-list' },
        blocks.map((block, i) => h('div', { class: 'item', onclick: () => select({ slide: s, block: i + 1 }, true) },
          h('code', {}, block.type), h('span', {}, plain(block.title ?? block.text ?? block.label ?? block.fact ?? '')))),
        h('div', { class: 'row', style: 'margin-top:8px' }, type,
          h('button', {
            onclick: () => {
              const facts = factIds();
              if (NEEDS_FACTS.has(type.value) && !facts.length) {
                toast('Add a figure first, in the Figures tab.', true);
                setTab('figures');
                return;
              }
              state.sel = { slide: s, block: blocks.length + 1 };
              edit([{ op: 'insert', path: [...slidePath(s), 'blocks'], value: SKELETONS[type.value](facts) }], { message: `${type.value} added` });
            },
          }, '+ Add block'))),
      h('h3', {}, 'Slide settings'),
      h('div', { class: 'card' }, fields(state.schema.properties.slides.items, slide, slidePath(s), ['blocks'])));
  }
  const block = slide.blocks?.[b - 1];
  if (!block) return h('div', { class: 'empty' }, 'This block no longer exists.');
  const schema = blockSchema(block.type);
  const count = slide.blocks.length;
  const path = blockPath(s, b);
  return h('div', {},
    h('div', { class: 'block-head' },
      h('button', { class: 'icon', title: 'Back to the slide', onclick: () => select({ slide: s }) }, `← Slide ${s}`),
      h('span', { class: 'type' }, block.type),
      h('span', { class: 'spacer' }),
      h('button', { class: 'icon', title: 'Move up', disabled: b === 1, onclick: () => { state.sel.block = b - 1; edit([{ op: 'move', path: [...slidePath(s), 'blocks'], from: b - 1, to: b - 2 }]); } }, '↑'),
      h('button', { class: 'icon', title: 'Move down', disabled: b === count, onclick: () => { state.sel.block = b + 1; edit([{ op: 'move', path: [...slidePath(s), 'blocks'], from: b - 1, to: b }]); } }, '↓'),
      h('button', { class: 'icon', title: 'Duplicate', onclick: () => { state.sel.block = b + 1; edit([{ op: 'duplicate', path: [...slidePath(s), 'blocks'], index: b - 1 }]); } }, '⧉'),
      h('button', { class: 'icon', title: 'Delete', onclick: () => { state.sel.block = null; edit([{ op: 'delete', path }], { message: 'Block deleted. Ctrl+Z to undo.' }); } }, '✕')),
    h('p', { class: 'hint', style: 'margin-bottom:12px' }, schema?.description ?? ''),
    schema ? h('div', { class: 'card' }, fields(schema, block, path, ['type'])) : jsonControl(block, path, true));
}

async function loadFacts() {
  const res = await api.get('/api/facts');
  state.facts = res.facts ?? [];
  if (state.tab === 'figures') renderPanel();
}

function where(fact) {
  if (!fact) return '';
  if (fact.formula) return `= ${fact.formula}`;
  if (fact.cell) return `${fact.source} › ${fact.cell}`;
  return [fact.source, fact.locator].filter(Boolean).join(' › ');
}

function figuresPanel() {
  const spec = state.spec;
  const sources = spec.sources ?? {};
  const facts = spec.facts ?? {};
  const shown = new Map(state.facts.map((f) => [f.id, f]));
  const tables = Object.entries(sources).filter(([, src]) => src?.file || src?.data);
  if (!state.table || !sources[state.table]) state.table = tables[0]?.[0] ?? null;

  const factCards = Object.entries(facts).map(([id, fact]) => {
    const info = shown.get(id);
    const open = state.open.has(`fact:${id}`);
    return h('div', { class: `fact${state.armed === id ? ' armed' : ''}` },
      h('div', { class: 'head', onclick: () => { state.open[open ? 'delete' : 'add'](`fact:${id}`); renderPanel(); } },
        h('code', {}, id),
        h('span', { class: 'where' }, where(fact)),
        h('span', { class: `value${info && info.ok === false ? ' bad' : ''}`, title: info?.slides?.length ? `Shown on slide ${info.slides.join(', ')}` : 'Not shown on a slide yet' }, info?.display ?? (info?.ok === false ? 'error' : '—'))),
      open ? h('div', { class: 'body' },
        fields(state.schema.definitions.fact, fact, ['facts', id], ['id', 'note']),
        h('div', { class: 'row', style: 'margin-bottom:6px' },
          fact.source && sources[fact.source] && (sources[fact.source].file || sources[fact.source].data)
            ? h('button', { class: 'soft', onclick: () => { state.armed = id; state.table = fact.source; renderPanel(); toast('Click the cell that holds this figure in the table below.'); } }, 'Pick the cell in the table')
            : null,
          h('span', { class: 'grow' }),
          h('button', { class: 'icon', onclick: () => edit([{ op: 'delete', path: ['facts', id] }], { message: `Figure ${id} deleted. Ctrl+Z to undo.` }) }, 'Delete'))) : null);
  });

  const sourceCards = Object.entries(sources).map(([id, src]) => {
    const open = state.open.has(`source:${id}`);
    return h('div', { class: 'fact' },
      h('div', { class: 'head', onclick: () => { state.open[open ? 'delete' : 'add'](`source:${id}`); renderPanel(); } },
        h('code', {}, id), h('span', { class: 'where' }, src?.title ?? '')),
      open ? h('div', { class: 'body' },
        fields(state.schema.properties.sources.additionalProperties, src, ['sources', id], ['data']),
        h('div', { class: 'row', style: 'margin-bottom:6px' }, h('span', { class: 'grow' }),
          h('button', { class: 'icon', onclick: () => edit([{ op: 'delete', path: ['sources', id] }], { message: `Source ${id} deleted. Ctrl+Z to undo.` }) }, 'Delete'))) : null);
  });

  const grid = h('div', { class: 'grid-wrap' }, h('div', { class: 'empty' }, tables.length ? 'Loading the table…' : 'No table source yet: add a source with a CSV or XLSX "file".'));
  if (state.table) loadTable(state.table, grid);

  return h('div', {},
    h('h3', {}, 'Figures'),
    h('p', { class: 'hint', style: 'margin-bottom:8px' }, 'Every figure on the slides comes from here. Write {{id}} in a text to show one.'),
    factCards.length ? factCards : h('div', { class: 'empty' }, 'No figure yet. Click a cell in a table below to create one.'),
    state.pending?.kind === 'fact' ? pendingForm('Id of the new figure', 'new_figure', (id) => {
      state.open.add(`fact:${id}`);
      return [{ op: 'set', path: ['facts', id], value: { source: Object.keys(sources)[0] ?? '', cell: '' } }];
    }, facts) : h('button', { class: 'soft', style: 'margin:4px 0 16px', onclick: () => { state.pending = { kind: 'fact' }; renderPanel(); } }, '+ Add figure'),
    h('h3', {}, 'Tables'),
    tables.length ? h('div', { class: 'row', style: 'margin-bottom:8px' },
      h('select', { class: 'inp grow', onchange: (e) => { state.table = e.target.value; renderPanel(); } },
        tables.map(([id, src]) => h('option', { value: id, selected: id === state.table }, `${id} · ${src.file ?? 'embedded data'}`)))) : null,
    h('p', { class: 'hint', style: 'margin-bottom:6px' }, state.armed ? `Click the cell for ${state.armed}.` : 'Click a cell to create a figure from it.'),
    state.pending?.kind === 'cell' ? pendingForm(`New figure from ${state.pending.source} › ${state.pending.cell} (${state.pending.text})`, state.pending.guess, (id) => {
      const { source, cell, unit } = state.pending;
      state.open.add(`fact:${id}`);
      return [{ op: 'set', path: ['facts', id], value: { source, cell, ...(unit ? { unit } : {}) } }];
    }, facts, (id) => `Figure ${id} created: write {{${id}}} in a text, or choose it in a block.`) : null,
    grid,
    h('h3', { style: 'margin-top:16px' }, 'Sources'),
    sourceCards,
    state.pending?.kind === 'source' ? pendingForm('Id of the new source', 'survey', (id) => {
      state.open.add(`source:${id}`);
      return [{ op: 'set', path: ['sources', id], value: { title: 'Exact title of the source', file: 'data/your-table.csv' } }];
    }, sources) : h('button', { class: 'soft', onclick: () => { state.pending = { kind: 'source' }; renderPanel(); } }, '+ Add source'));
}

/** A small inline form asking for a new id; `ops(id)` gives the edits to make. */
function pendingForm(title, guess, ops, taken, message) {
  const input = h('input', { type: 'text', class: 'inp grow', value: guess });
  const submit = async () => {
    const id = input.value.trim();
    if (!ID.test(id) || taken[id]) {
      toast(taken[id] ? `"${id}" is already used.` : 'Use letters, digits and _, starting with a letter.', true);
      input.focus();
      return;
    }
    const todo = ops(id);
    state.pending = null;
    await edit(todo, { message: message ? message(id) : undefined });
    loadFacts();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submit();
    if (e.key === 'Escape') { state.pending = null; renderPanel(); }
  });
  setTimeout(() => { input.focus(); input.select(); });
  return h('div', { class: 'card', style: 'border-color:#f2a600' },
    h('div', { style: 'font-weight:600;margin-bottom:6px' }, title),
    h('div', { class: 'row' }, input, h('button', { onclick: submit }, 'Create'),
      h('button', { class: 'icon', onclick: () => { state.pending = null; renderPanel(); } }, 'Cancel')));
}

const column = (n) => { let s = ''; let i = n; while (i > 0) { const r = (i - 1) % 26; s = String.fromCharCode(65 + r) + s; i = Math.floor((i - 1) / 26); } return s; };

async function loadTable(sourceId, container) {
  const res = await api.get(`/api/table?source=${encodeURIComponent(sourceId)}`);
  if (res.error) {
    container.replaceChildren(h('div', { class: 'empty' }, res.error));
    return;
  }
  const facts = state.spec.facts ?? {};
  const prefix = res.sheet && res.sheets?.length > 1 ? `${res.sheet}!` : '';
  const used = new Set(Object.values(facts).filter((f) => f.source === sourceId && f.cell).map((f) => String(f.cell).replace(/^.*!/, '')));
  const width = Math.max(0, ...res.rows.map((r) => r.length));
  const pick = (r, c) => async () => {
    const ref = `${prefix}${column(c)}${r}`;
    if (state.armed) {
      const id = state.armed;
      state.armed = null;
      await edit([{ op: 'set', path: ['facts', id, 'source'], value: sourceId }, { op: 'set', path: ['facts', id, 'cell'], value: ref }], { message: `${id} now reads ${sourceId} › ${ref}` });
      loadFacts();
      return;
    }
    const rowName = res.rows[r - 1]?.[0] ?? '';
    const colName = res.rows[0]?.[c - 1] ?? '';
    const text = res.rows[r - 1]?.[c - 1] ?? '';
    let guess = slug(`${rowName} ${c > 1 && r > 1 ? colName : ''}`) || `cell_${ref.toLowerCase()}`;
    if (!/^[a-z_]/.test(guess)) guess = `v_${guess}`;
    while (facts[guess]) guess = `${guess}_2`;
    state.pending = { kind: 'cell', source: sourceId, cell: ref, text, guess, unit: /%/.test(colName) || /%/.test(text) ? '%' : undefined };
    renderPanel();
  };
  container.replaceChildren(h('table', { class: 'grid' },
    h('tr', {}, h('th', { class: 'rowhead' }, ''), Array.from({ length: width }, (_, c) => h('th', {}, column(c + 1)))),
    res.rows.map((row, r) => h('tr', {},
      h('th', { class: 'rowhead' }, r + 1),
      Array.from({ length: width }, (_, c) => {
        const text = row[c] ?? '';
        const ref = `${column(c + 1)}${r + 1}`;
        return h('td', { class: `${used.has(ref) ? 'used' : ''}${/^-?[\d\s.,]+%?$/.test(text) ? ' num' : ''}`, title: `${ref}: ${text}`, onclick: pick(r + 1, c + 1) }, text);
      })))));
}

function designPanel() {
  const root = state.schema.properties;
  const subset = { properties: Object.fromEntries(['title', 'format', 'typography', 'tone', 'locale', 'brand', 'footer'].map((k) => [k, root[k]])) };
  return h('div', {},
    h('h3', {}, 'Infographic'),
    h('div', { class: 'card' }, fields(subset, state.spec, [])),
    h('p', { class: 'hint' }, 'Format and typography apply to every slide. Each slide can change its tone in its own settings.'));
}

function checksPanel() {
  const order = { error: 0, warning: 1, info: 2 };
  const list = [...state.issues].sort((a, b) => order[a.level] - order[b.level] || (a.slide ?? 0) - (b.slide ?? 0));
  const errors = list.filter((i) => i.level === 'error').length;
  const warnings = list.filter((i) => i.level === 'warning').length;
  return h('div', {},
    h('div', { class: `status ${errors ? 'bad' : warnings ? 'warn' : 'ok'}` },
      errors ? `${errors} error${errors > 1 ? 's' : ''}: export blocked` : warnings ? `${warnings} warning${warnings > 1 ? 's' : ''}` : 'No problems found'),
    list.map((i) => h('button', { class: `issue lvl-${i.level}`, onclick: () => i.slide && select({ slide: i.slide, block: i.block }, true) },
      h('div', { class: 'where' }, h('span', { class: 'code' }, i.code), ' ',
        [i.slide ? `slide ${i.slide}` : '', i.block ? `block ${i.block}${i.type ? ` (${i.type})` : ''}` : '', !i.slide && i.path ? i.path : ''].filter(Boolean).join(' · ')),
      h('div', {}, i.message),
      i.hint ? h('div', { class: 'hint' }, `→ ${i.hint}`) : null)));
}

function renderAll() {
  renderHistory();
  renderNav();
  renderPanel();
}

// ——— start, and follow changes made anywhere (here or in another editor) ———

async function refresh() {
  const res = await api.get('/api/state');
  state.error = res.error ?? null;
  if (res.spec) state.spec = res.spec;
  state.history = res.history;
  clampSelection();
  renderHistory();
  renderNav();
  // Do not rebuild the form under the user's cursor.
  if (!$('#panel').contains(document.activeElement)) renderPanel();
  if (state.tab === 'figures') loadFacts();
}

const live = $('#live');
const events = new EventSource('/events');
events.addEventListener('change', () => { reloadFrame(); refresh(); });
events.onopen = () => live.classList.remove('off');
events.onerror = () => live.classList.add('off');

(async () => {
  const res = await api.get('/api/state');
  Object.assign(state, { schema: res.schema, blocks: res.blocks, formats: res.formats, typography: res.typography });
  state.error = res.error ?? null;
  state.spec = res.spec ?? null;
  state.history = res.history;
  setTab('edit');
  renderAll();
  reloadFrame();
  loadFacts();
})();
