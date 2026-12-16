import { didYouMean } from '../suggest.js';

const COLUMN_KEYS = ['label', 'values', 'facts', 'source', 'unit', 'decimals', 'scale', 'prefix', 'sign'];
const sortItems = (list, order, value) => [...list].sort((a, b) => {
  const va = value(a);
  const vb = value(b);
  if (va == null) return vb == null ? 0 : 1;
  if (vb == null) return -1;
  return order === 'asc' ? va - vb : vb - va;
});

/** Labels named in "highlight" that are not in the list: a warning with the closest label. */
function checkHighlight(ctx, highlight, labels, what) {
  for (const h of highlight) {
    if (!labels.includes(h)) {
      ctx.warn('unknown-highlight', `"highlight" names "${h}", which is not ${what}.`, `${didYouMean(h, labels)}Labels: ${labels.join(', ')}.`);
    }
  }
}

export const table = {
  type: 'table',
  description: 'A table of figures: row labels and 1 to 5 columns, every cell read from its source. One column can be drawn as bars.',
  props: {
    title: { type: 'text', desc: 'what the table shows, unit included' },
    source: { type: 'source', desc: 'id of the table source the ranges are read from' },
    labels: { type: 'labels', required: true, desc: 'row labels: a range of the source ("A2:A7") or a list' },
    header: { type: 'text', desc: 'heading of the label column ("Department")' },
    columns: { type: 'array', required: true, desc: 'list of { label, values: "B2:B7" (or facts: [ids]), unit?, decimals?, scale?, sign?, prefix?, source? }' },
    bars: { type: 'text', desc: 'label of a column to draw as bars from zero (values of 0 or more)' },
    highlight: { type: 'labels', desc: 'row label (or list) to emphasize' },
    sort: { type: 'enum', values: ['none', 'desc', 'asc'], desc: 'order of the rows by the "sortBy" column; keep "none" for ordered rows (years, brackets)' },
    sortBy: { type: 'text', desc: 'label of the column to sort by (default: the bars column, else the first one)' },
    note: { type: 'text', desc: 'reading note under the table' },
  },
  render(p, ctx) {
    const defs = Array.isArray(p.columns) ? p.columns : [];
    if (!defs.length) {
      ctx.error('missing-prop', 'A table needs at least one column in "columns".', 'Each column is { "label": "2026", "values": "C2:C7" }.');
      return '';
    }
    const labelSource = p.source ?? defs.find((c) => c?.source)?.source;
    if (!Array.isArray(p.labels) && !labelSource) {
      ctx.error('missing-prop', 'The row labels are a range, but the table gives no "source".', 'Set "source" to the table source, or give "labels" as a list.');
      return '';
    }
    const labels = ctx.labels(labelSource, p.labels, 'Row labels of the table');
    if (!labels) return '';

    const columns = [];
    defs.forEach((col, index) => {
      if (!col || typeof col !== 'object') {
        ctx.error('invalid-prop', `columns[${index}] must be an object { label, values }.`);
        return;
      }
      const label = String(col.label ?? '');
      for (const key of Object.keys(col)) {
        if (!COLUMN_KEYS.includes(key)) {
          ctx.error('unknown-prop', `Unknown property "${key}" in column "${label}".`, `${didYouMean(key, COLUMN_KEYS)}Column properties: ${COLUMN_KEYS.join(', ')}.`);
        }
      }
      let cells;
      if (col.values) {
        const source = col.source ?? p.source;
        if (!source) {
          ctx.error('missing-prop', `Column "${label}" reads a range but no "source" is given.`, 'Set "source" on the table or on the column.');
          return;
        }
        const items = ctx.series({ source, labels, values: col.values, unit: col.unit, decimals: col.decimals, scale: col.scale, prefix: col.prefix, sign: col.sign });
        if (!items.length) return;
        cells = items.map((it) => it.fact);
      } else if (Array.isArray(col.facts)) {
        if (col.facts.length !== labels.length) {
          ctx.error('invalid-prop', `Column "${label}" has ${col.facts.length} figures for ${labels.length} rows.`, 'Give one fact id per row, or null for a cell without data.');
          return;
        }
        cells = col.facts.map((ref) => (ref == null ? { empty: true } : ctx.fact(ref)));
      } else {
        ctx.error('missing-prop', `Column "${label}" needs "values" (a range such as "B2:B7") or "facts" (one fact id per row).`);
        return;
      }
      const facts = cells.filter((f) => f && !f.empty);
      const units = new Set(facts.map((f) => f.unit ?? ''));
      if (units.size > 1) {
        ctx.error('mixed-units', `Column "${label}" mixes several units (${[...units].map((u) => u || 'no unit').join(', ')}).`, 'One column, one unit.');
      }
      columns.push({ label, index, cells });
    });
    if (!columns.length) return '';

    if (labels.length > 12) ctx.warn('too-many-items', `${labels.length} rows: past 12, keep the rows that carry the message.`, 'Sort the table and keep the top rows, or split it over two slides.');
    const maxColumns = ctx.wide ? 6 : 4;
    if (columns.length > maxColumns) ctx.warn('too-many-columns', `${columns.length} columns: past ${maxColumns} in this format, the table is hard to read.`, 'Keep the columns that carry the message.');

    const byLabel = (name, what) => {
      if (name == null) return null;
      const found = columns.find((c) => c.label === String(name));
      if (!found) ctx.error('invalid-prop', `"${what}" names column "${name}", which is not in "columns".`, `${didYouMean(String(name), columns.map((c) => c.label))}Columns: ${columns.map((c) => c.label).join(', ')}.`);
      return found ?? null;
    };
    const bars = byLabel(p.bars, 'bars');
    if (bars && bars.cells.some((f) => f?.ok && f.value < 0)) {
      ctx.error('negative-value', `Column "${bars.label}" has negative values: it cannot be drawn as bars.`, 'Remove "bars", or draw a column of values of 0 or more.');
    }
    const barMax = bars ? Math.max(0, ...bars.cells.map((f) => (f?.ok ? f.value : 0))) || 1 : 1;
    const barReserve = bars ? Math.max(2.6, ...bars.cells.map((f) => (f?.display ?? '').length * 0.6 + 0.6)) : 0;

    let rows = labels.map((label, i) => ({ label, i, cells: columns.map((c) => c.cells[i]) }));
    if (p.sort && p.sort !== 'none') {
      const key = byLabel(p.sortBy, 'sortBy') ?? bars ?? columns[0];
      const at = columns.indexOf(key);
      rows = sortItems(rows, p.sort, (r) => (r.cells[at]?.ok ? r.cells[at].value : null));
    }
    const highlight = new Set([].concat(p.highlight ?? []).map(String));
    checkHighlight(ctx, highlight, labels, 'a row of the table');

    const template = ['minmax(0, 1fr)', ...columns.map((c) => (c === bars ? 'minmax(0, 1.3fr)' : 'auto'))].join(' ');
    const head = `<div class="ff-tr ff-tr--head"><div class="ff-th ff-td-label"${ctx.prop('header')}>${ctx.text(p.header ?? '', { numbers: false })}</div>`
      + columns.map((c) => `<div class="ff-th${c === bars ? '' : ' ff-td-num'}"${ctx.prop(`columns.${c.index}.label`)}>${ctx.text(c.label, { numbers: false })}</div>`).join('')
      + '</div>';
    const body = rows.map((r) => {
      const state = highlight.size ? (highlight.has(r.label) ? ' is-hi' : ' is-dim') : '';
      const label = `<div class="ff-td ff-td-label"${Array.isArray(p.labels) ? ctx.prop(`labels.${r.i}`) : ''}>${ctx.text(r.label, { numbers: false })}</div>`;
      const cells = r.cells.map((f, ci) => {
        const shown = f?.empty ? '<span class="ff-td-empty">–</span>' : ctx.factHtml(f);
        if (columns[ci] !== bars) return `<div class="ff-td ff-td-num">${shown}</div>`;
        const ratio = f?.ok ? Math.max(0, f.value) / barMax : 0;
        return `<div class="ff-td ff-td-bar" style="--reserve:${barReserve.toFixed(2)}em"><div class="ff-bar" style="--p:${ratio.toFixed(4)}"></div>`
          + `<span class="ff-bar-value">${shown}</span></div>`;
      }).join('');
      return `<div class="ff-tr${state}">${label}${cells}</div>`;
    }).join('');

    return (p.title ? `<div class="ff-chart-title"${ctx.prop('title')}>${ctx.text(p.title)}</div>` : '')
      + `<div class="ff-table" style="grid-template-columns:${template}">${head}${body}</div>`
      + (p.note ? `<p class="ff-chart-note"${ctx.prop('note')}>${ctx.text(p.note)}</p>` : '');
  },
};

/** Competition ranks ("1, 2, 2, 4"): equal values share a rank. */
function ranks(items, order) {
  const value = (it) => it.fact.value;
  return new Map(items.map((it) => [it, 1 + items.filter((o) => (order === 'asc' ? value(o) < value(it) : value(o) > value(it))).length]));
}

export const ranking = {
  type: 'ranking',
  description: 'A ranking: items in order of their value, with their rank, a bar, and the places gained or lost since a previous period.',
  props: {
    title: { type: 'text', desc: 'what is ranked, unit included' },
    items: { type: 'array', desc: 'list of { label, fact }, or use "series"' },
    series: { type: 'series', desc: '{ source, labels: "A2:A11", values: "B2:B11", unit? } read straight from the table' },
    previous: { type: 'series', desc: 'values of the previous period, { source?, labels?, values }: shows the places gained or lost (labels default to the series labels)' },
    order: { type: 'enum', values: ['desc', 'asc'], desc: '"asc" when the lowest value ranks first (a time, a price)' },
    top: { type: 'number', desc: 'show only the first N items' },
    highlight: { type: 'labels', desc: 'label (or list) to emphasize' },
    bars: { type: 'boolean', desc: 'draw a bar under each item (default true)' },
    newLabel: { type: 'text', desc: 'shown for an item absent from the previous period (default "new")' },
    note: { type: 'text', desc: 'reading note under the ranking' },
  },
  render(p, ctx) {
    const items = ctx.items(p, { use: false });
    if (!items.length || !ctx.checkUnits(items)) return '';
    const order = p.order ?? 'desc';
    const drawBars = p.bars !== false;
    if (drawBars && items.some((it) => it.fact.value < 0)) {
      ctx.error('negative-value', 'The ranking has negative values: they cannot be drawn as bars.', 'Set "bars": false.');
      return '';
    }
    const sorted = sortItems(items, order, (it) => it.fact.value);
    const rank = ranks(sorted, order);

    let previousRank = null;
    if (p.previous) {
      const def = { ...p.previous };
      // By default "previous" reads like the series: same source, labels and display.
      for (const key of ['source', 'labels', 'unit', 'scale', 'decimals', 'prefix']) def[key] ??= p.series?.[key];
      def.unit ??= items[0].fact.unit;
      if (!def.labels) {
        ctx.error('missing-prop', '"previous" needs "labels" to match its values with the items.', 'Add "labels": "A2:A11" (or a list) to "previous".');
      } else {
        const before = ctx.series(def, { shown: false }).filter((it) => it.fact);
        const units = new Set([...before, ...items].map((it) => it.fact.unit ?? ''));
        if (units.size > 1) ctx.error('mixed-units', '"previous" does not use the unit of the ranking.', 'Compare values of the same kind.');
        const beforeRank = ranks(before, order);
        previousRank = new Map(before.map((it) => [it.label, beforeRank.get(it)]));
      }
    }

    const shown = p.top != null && p.top > 0 ? sorted.slice(0, p.top) : sorted;
    // Items left out by "top" still set the ranks: they are traced as values used, not shown.
    for (const it of sorted) ctx.use(it.fact, { shown: shown.includes(it) });
    if (shown.length > 10) ctx.warn('too-many-items', `${shown.length} items in the ranking: past 10, show the top ones with "top".`);
    const highlight = new Set([].concat(p.highlight ?? []).map(String));
    checkHighlight(ctx, highlight, items.map((it) => it.label), 'an item of the ranking');

    const max = Math.max(...items.map((it) => it.fact.value)) || 1;
    const move = (it) => {
      if (!previousRank) return '';
      const before = previousRank.get(it.label);
      if (before == null) return `<div class="ff-rank-move is-new"${ctx.prop('newLabel')}>${ctx.text(p.newLabel ?? 'new', { numbers: false })}</div>`;
      const delta = before - rank.get(it);
      if (delta === 0) return `<div class="ff-rank-move is-same">${ctx.icon('equal', 'ff-rank-icon')}</div>`;
      return `<div class="ff-rank-move ${delta > 0 ? 'is-up' : 'is-down'}">${ctx.icon(delta > 0 ? 'arrow-up' : 'arrow-down', 'ff-rank-icon')}<span>${Math.abs(delta)}</span></div>`;
    };
    const rows = shown.map((it) => {
      const hi = highlight.size ? highlight.has(it.label) : rank.get(it) === 1;
      const state = hi ? ' is-hi' : highlight.size ? ' is-dim' : '';
      return `<div class="ff-rank-row${state}"><div class="ff-rank-no">${rank.get(it)}</div>`
        + '<div class="ff-rank-main"><div class="ff-rank-line">'
        + `<span class="ff-rank-label">${ctx.text(it.label, { numbers: false })}</span>`
        + `<span class="ff-rank-value">${ctx.factHtml(it.fact)}</span></div>`
        + (drawBars ? `<div class="ff-rank-track"><div class="ff-rank-bar" style="--p:${(it.fact.value / max).toFixed(4)}"></div></div>` : '')
        + `</div>${move(it)}</div>`;
    });
    return (p.title ? `<div class="ff-chart-title"${ctx.prop('title')}>${ctx.text(p.title)}</div>` : '')
      + `<div class="ff-ranking${previousRank ? ' has-move' : ''}">${rows.join('')}</div>`
      + (p.note ? `<p class="ff-chart-note"${ctx.prop('note')}>${ctx.text(p.note)}</p>` : '');
  },
};
