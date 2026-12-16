import { didYouMean } from '../suggest.js';
import { formatValue } from '../text.js';

const MAX_LINES = 4;
const HEIGHTS = { s: 0.75, m: 1, l: 1.3 };
// Font sizes of the chart labels, in em of the slide (keep them in step with styles.css).
const TICK = 0.76;
const XLABEL = 0.8;
const VALUE = 0.82;
const END = 0.86;
/** Rough width of a text, in em of its own font size (generous, so labels never leave the slide). */
function textWidth(str) {
  let w = 0;
  for (const ch of String(str)) {
    if (/[0-9]/.test(ch)) w += 0.64;
    else if (ch === '%' || ch === '‰') w += 0.92;
    else if (/[\s\u00a0\u202f]/.test(ch)) w += 0.28;
    else if (/[.,:;'’!|]/.test(ch)) w += 0.3;
    else if (/[A-Z€$£WMm]/.test(ch)) w += 0.72;
    else w += 0.56;
  }
  return w;
}

const isWordUnit = (unit) => /^\p{L}{3,}/u.test(unit ?? '');
const pct = (v) => `${v.toFixed(3)}%`;

/** A round step giving about `target` intervals over `range` (1, 2, 2.5 or 5 × 10^k). */
function niceStep(range, target) {
  const raw = range / target;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const f = raw / mag;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
}

function valueScale(lo, hi, min, max) {
  let from = min ?? Math.min(0, lo);
  let to = max ?? hi;
  if (to <= from) to = from + 1;
  const step = niceStep(to - from, 4);
  if (min == null) from = Math.floor(from / step + 1e-9) * step;
  if (max == null) to = Math.ceil(to / step - 1e-9) * step;
  const ticks = [];
  for (let v = Math.ceil(from / step - 1e-9) * step; v <= to + step * 1e-6; v += step) ticks.push(Number(v.toFixed(10)));
  const decimals = Number.isInteger(Number(step.toFixed(10))) ? 0 : String(Number(step.toFixed(10))).split('.')[1].length;
  return { from, to, ticks, decimals };
}

/** Horizontal positions (0–100): proportional when the labels are increasing numbers (years), even otherwise. */
function positions(labels) {
  const nums = labels.map((l) => (/^\s*-?\d+(\.\d+)?\s*$/.test(l) ? Number(l) : NaN));
  const numeric = nums.every(Number.isFinite) && nums.every((v, i) => i === 0 || v > nums[i - 1]);
  const n = labels.length;
  return numeric
    ? nums.map((v) => ((v - nums[0]) / (nums[n - 1] - nums[0])) * 100)
    : labels.map((_, i) => (i / (n - 1)) * 100);
}

export const lineChart = {
  type: 'line-chart',
  description: 'Lines showing how 1 to 4 measures change over time. Each line is named and valued at its end, so no legend is needed.',
  props: {
    title: { type: 'text', desc: 'what is measured, among whom, in which unit' },
    series: { type: 'series', desc: 'one line read from the table: { source, labels: "A2:A9", values: "B2:B9", unit? }' },
    items: { type: 'array', desc: 'one line as a list of { label, fact }' },
    name: { type: 'text', desc: 'name of a single line, printed at its end' },
    lines: { type: 'array', desc: '2 to 4 lines: [{ name, series } or { name, items }], with the same periods' },
    highlight: { type: 'labels', desc: 'name of the line to emphasize; the others are dimmed' },
    show: { type: 'enum', values: ['ends', 'last', 'all', 'none'], desc: 'values printed on the chart (default: ends for one line, last for several)' },
    min: { type: 'number', desc: 'bottom of the value axis (default: 0, or lower for negative values)' },
    max: { type: 'number', desc: 'top of the value axis (default: a round number above the largest value)' },
    area: { type: 'boolean', desc: 'shade the area under a single line' },
    height: { type: 'enum', values: ['s', 'm', 'l'] },
    note: { type: 'text', desc: 'reading note under the chart' },
  },
  render(p, ctx) {
    const multi = Array.isArray(p.lines);
    if (multi && (p.series || p.items)) {
      ctx.warn('invalid-prop', 'Give either "lines" or "series"/"items", not both: "series" and "items" are ignored.');
    }
    const defs = multi ? p.lines : [{ name: p.name, series: p.series, items: p.items }];
    if (!defs.length) {
      ctx.error('missing-prop', '"lines" is empty.');
      return '';
    }
    if (defs.length > MAX_LINES) {
      ctx.warn('too-many-items', `${defs.length} lines: past ${MAX_LINES}, they tangle.`, 'Keep the lines that carry the message, or split them into two charts.');
    }

    const lines = [];
    defs.forEach((def, i) => {
      if (!def || typeof def !== 'object') {
        ctx.error('invalid-prop', `lines[${i}] must be an object { name, series } or { name, items }.`);
        return;
      }
      if (multi && !def.name) ctx.error('missing-prop', `lines[${i}] has no "name": every line is named at its end.`);
      lines.push({ name: def.name ?? '', items: ctx.items(def), color: ctx.color(i) });
    });
    if (!lines.length || lines.some((l) => !l.items.length)) return '';

    const all = lines.flatMap((l) => l.items);
    if (!ctx.checkUnits(all)) return '';
    const first = lines[0];
    if (first.items.length < 2) {
      ctx.error('too-few-items', 'A line needs at least 2 points.', 'For a single value, use big-number.');
      return '';
    }
    const labels = first.items.map((it) => String(it.label));
    for (const line of lines.slice(1)) {
      const same = line.items.length === labels.length && line.items.every((it, i) => String(it.label) === labels[i]);
      if (!same) {
        ctx.error('mismatched-series', `Line "${line.name}" does not cover the same periods as "${first.name}".`,
          'Every line needs one value per period, in the same order.');
        return '';
      }
    }

    // Value axis
    const values = all.map((it) => it.fact.value);
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    let { min, max } = p;
    if (min != null && min > lo) {
      ctx.error('invalid-prop', `"min" (${min}) is above the smallest value (${lo}): points would be cut.`);
      min = undefined;
    }
    if (max != null && max < hi) {
      ctx.error('invalid-prop', `"max" (${max}) is below the largest value (${hi}): points would be cut.`);
      max = undefined;
    }
    if (min != null && min > 0 && !p.note) {
      ctx.warn('truncated-axis', `The value axis starts at ${min}, not 0: changes look bigger than they are.`,
        'Say so in "note", or remove "min".');
    }
    const axis = valueScale(lo, hi, min, max);
    const span = axis.to - axis.from;
    const y = (v) => ((axis.to - v) / span) * 100;
    const { unit, prefix } = first.items[0].fact;
    const tickText = (v) => formatValue(v, {
      locale: ctx.locale, decimals: axis.decimals, prefix, unit: isWordUnit(unit) ? undefined : unit,
    });

    // Geometry, in em of the slide font size.
    const f = ctx.format;
    const contentEm = (f.width - 2 * f.pad) / f.base;
    const tall = f.height / f.width > 1.5;
    const H = contentEm * (ctx.wide ? 0.27 : tall ? 0.66 : 0.5) * (HEIGHTS[p.height] ?? 1);
    const show = p.show ?? (lines.length > 1 ? 'last' : 'ends');
    const n = labels.length;
    let showAll = show === 'all';
    if (showAll && n > 12) {
      ctx.warn('too-many-items', `${n} points: too many to print every value.`, 'Use "show": "ends" or "last".');
      showAll = false;
    }
    const highlight = new Set([].concat(p.highlight ?? []).map(String));
    for (const h of highlight) {
      if (!lines.some((l) => l.name === h)) {
        ctx.warn('unknown-highlight', `"highlight" names "${h}", which is not the name of a line.`, `${didYouMean(h, lines.map((l) => l.name))}Lines: ${lines.map((l) => l.name).join(', ')}.`);
      }
    }
    const dim = (line) => highlight.size > 0 && !highlight.has(line.name);

    const tickW = Math.max(...axis.ticks.map((t) => textWidth(tickText(t)))) * TICK;
    const gutterL = tickW + 0.55;
    const endText = (line) => (show === 'none' ? '' : line.items[n - 1].fact.display);
    const endW = (line) => {
      const value = textWidth(endText(line)) * 1.04;
      const name = line.name ? textWidth(line.name) + (value ? 0.3 : 0) : 0;
      const key = lines.length > 1 ? 1.15 : 0;
      return (key + value + name) * END;
    };
    const gutterR = Math.max(0.4, ...lines.map(endW)) + 0.6;
    if (gutterR > contentEm * 0.38) {
      ctx.warn('long-label', 'The line names are long: the plot loses much of its width.', 'Keep line names under 15 characters.');
    }
    const W = contentEm - gutterL - gutterR;
    const xs = positions(labels);
    const xEm = xs.map((x) => (x / 100) * W);

    // Period labels: thin them out so they do not collide.
    const xLabelW = (i) => textWidth(labels[i]) * XLABEL;
    const keep = new Set([0, n - 1]);
    let prev = 0;
    for (let i = 1; i < n - 1; i += 1) {
      const room = (a, b) => xEm[b] - xEm[a] - (xLabelW(a) + xLabelW(b)) / 2;
      if (room(prev, i) >= 0.5 && room(i, n - 1) >= 0.5) {
        keep.add(i);
        prev = i;
      }
    }
    const xLabels = [...keep].sort((a, b) => a - b).map((i) => {
      const half = xLabelW(i) / 2;
      let shift = -half;
      if (i === 0) shift = -Math.min(half, gutterL - 0.1);
      if (i === n - 1) shift = -Math.max(half, xLabelW(i) - (gutterR - 0.1));
      return `<span class="ff-lc-x" data-label style="left:${pct(xs[i])};margin-left:${(shift / XLABEL).toFixed(3)}em">${ctx.text(labels[i], { numbers: false })}</span>`;
    });

    // Grid
    const grid = axis.ticks.map((t) => `<div class="ff-lc-grid${t === 0 && axis.from < 0 ? ' is-zero' : ''}" style="top:${pct(y(t))}">`
      + `<span class="ff-lc-tick">${tickText(t)}</span></div>`);

    // Lines, drawn dimmed first so the emphasized ones sit on top.
    const order = [...lines].sort((a, b) => Number(dim(b)) - Number(dim(a)));
    const svg = [];
    if (p.area) {
      if (lines.length > 1) ctx.warn('invalid-prop', '"area" only applies to a single line (ignored).');
      else if (axis.from !== 0) ctx.warn('invalid-prop', '"area" needs a value axis starting at 0 (ignored).');
      else {
        const pts = first.items.map((it, i) => `${(xs[i] * 10).toFixed(1)},${(y(it.fact.value) * 10).toFixed(1)}`);
        svg.push(`<path class="ff-lc-area" d="M${pts.join('L')}L${(xs[n - 1] * 10).toFixed(1)},1000L0,1000Z"/>`);
      }
    }
    for (const line of order) {
      const pts = line.items.map((it, i) => `${(xs[i] * 10).toFixed(1)},${(y(it.fact.value) * 10).toFixed(1)}`).join(' ');
      svg.push(`<polyline class="ff-lc-line${dim(line) ? ' is-dim' : ''}" style="--c:${line.color}" points="${pts}"/>`);
    }

    // Points and their values
    const marks = [];
    const edge = (1.7 / H) * 100;
    for (const line of order) {
      const cls = dim(line) ? ' is-dim' : '';
      line.items.forEach((it, i) => {
        const v = it.fact.value;
        const labelled = i < n - 1 && (showAll || (show === 'ends' && i === 0));
        if (n <= 12 || labelled || i === n - 1) {
          marks.push(`<i class="ff-lc-dot${cls}" style="--c:${line.color};left:${pct(xs[i])};top:${pct(y(v))}"></i>`);
        }
        if (!labelled) return;
        const near = [line.items[i - 1], line.items[i + 1]].filter(Boolean).map((o) => o.fact.value);
        let above = v >= near.reduce((a, b) => a + b, 0) / near.length;
        // The plot keeps room above it for labels (--head), not below, where the periods are.
        if (y(v) > 100 - edge) above = true;
        marks.push(`<span class="ff-lc-val${cls}${above ? '' : ' is-below'}${i === 0 ? ' is-start' : ''}" data-label `
          + `style="left:${pct(xs[i])};top:${pct(y(v))}">${ctx.factHtml(it.fact)}</span>`);
      });
    }

    // Line ends: value and name, pushed apart so they never overlap.
    const lineH = 1.2 * END;
    const ends = lines.map((line) => ({ line, at: (y(line.items[n - 1].fact.value) / 100) * H })).sort((a, b) => a.at - b.at);
    for (let k = 1; k < ends.length; k += 1) ends[k].at = Math.max(ends[k].at, ends[k - 1].at + lineH);
    const spill = ends.length ? ends[ends.length - 1].at - (H + 0.3) : 0;
    if (spill > 0) {
      ends.forEach((e) => { e.at -= spill; });
      for (let k = 0; k < ends.length; k += 1) ends[k].at = Math.max(ends[k].at, k ? ends[k - 1].at + lineH : -0.3);
    }
    const endLabels = ends.map(({ line, at }) => {
      const value = endText(line);
      if (!value && !line.name) return '';
      const fact = line.items[n - 1].fact;
      return `<span class="ff-lc-end${dim(line) ? ' is-dim' : ''}" data-label style="top:${pct((at / H) * 100)}">`
        + (lines.length > 1 ? `<i class="ff-lc-key" style="--c:${line.color}"></i>` : '')
        + (value ? ctx.factHtml(fact, 'ff-lc-end-value') : '')
        + (line.name ? `<span class="ff-lc-name">${ctx.text(line.name, { numbers: false })}</span>` : '')
        + '</span>';
    });

    const head = showAll || show === 'ends' ? 1.3 : 0.5;
    return (p.title ? `<div class="ff-chart-title"${ctx.prop('title')}>${ctx.text(p.title)}</div>` : '')
      + `<div class="ff-lc" style="--h:${H.toFixed(2)}em;--gl:${gutterL.toFixed(2)}em;--gr:${gutterR.toFixed(2)}em;--head:${head}em">`
      + `<div class="ff-lc-plot">${grid.join('')}`
      + `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none" aria-hidden="true">${svg.join('')}</svg>`
      + `${marks.join('')}${endLabels.join('')}</div>`
      + `<div class="ff-lc-xaxis">${xLabels.join('')}</div></div>`
      + (p.note ? `<p class="ff-chart-note"${ctx.prop('note')}>${ctx.text(p.note)}</p>` : '');
  },
};
