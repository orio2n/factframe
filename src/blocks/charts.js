import { didYouMean } from '../suggest.js';
import { formatValue, roundForDisplay } from '../text.js';

const ITEMS_DESC = 'list of { label, fact }, or use "series"';
const SERIES_DESC = '{ source, labels: "A2:A6", values: "B2:B6", unit? } read straight from the table';

export const barChart = {
  type: 'bar-chart',
  description: 'Horizontal bars from zero, with the value at the tip of each bar. Compares quantities across categories.',
  props: {
    title: { type: 'text', desc: 'what the chart measures, unit included' },
    items: { type: 'array', desc: ITEMS_DESC },
    series: { type: 'series', desc: SERIES_DESC },
    highlight: { type: 'labels', desc: 'label (or list) to emphasize; the other bars are dimmed' },
    sort: { type: 'enum', values: ['none', 'desc', 'asc'], desc: 'keep "none" for ordered categories (brackets, days…)' },
    max: { type: 'number', desc: 'value of a full-width bar (default: the largest value)' },
    layout: { type: 'enum', values: ['stacked', 'inline'], desc: 'label above (stacked) or left of (inline) the bar' },
    note: { type: 'text', desc: 'reading note under the chart' },
  },
  render(p, ctx) {
    let items = ctx.items(p);
    if (!items.length || !ctx.checkUnits(items)) return '';
    if (items.some((it) => it.fact.value < 0)) {
      ctx.error('negative-value', 'Negative bars are not supported yet.', 'Use a comparison or a text to show a decrease.');
      return '';
    }
    if (items.length > 10) ctx.warn('too-many-items', `${items.length} bars: past 10, keep the top ones and group the rest as "Other".`);
    if (p.sort === 'desc') items = [...items].sort((a, b) => b.fact.value - a.fact.value);
    if (p.sort === 'asc') items = [...items].sort((a, b) => a.fact.value - b.fact.value);

    const dataMax = Math.max(...items.map((it) => it.fact.value));
    let max = p.max ?? dataMax;
    if (p.max != null && p.max < dataMax) {
      ctx.error('invalid-prop', `"max" (${p.max}) is smaller than the largest value (${dataMax}): bars would be cut.`);
      max = dataMax;
    }
    if (max <= 0) max = 1;

    const highlight = new Set([].concat(p.highlight ?? []).map(String));
    for (const h of highlight) {
      if (!items.some((it) => it.label === h)) {
        ctx.warn('unknown-highlight', `"highlight" names "${h}", which is not a label of the chart.`, `${didYouMean(h, items.map((it) => it.label))}Labels: ${items.map((it) => it.label).join(', ')}.`);
      }
    }
    const reserve = Math.max(2.6, ...items.map((it) => it.fact.display.length * 0.6 + 0.6));
    const layout = p.layout ?? (ctx.wide ? 'inline' : 'stacked');

    const rows = items.map((it) => {
      const state = highlight.size ? (highlight.has(it.label) ? ' is-hi' : ' is-dim') : '';
      return `<div class="ff-bar-row${state}">`
        + `<div class="ff-bar-label">${ctx.text(it.label, { numbers: false })}</div>`
        + `<div class="ff-bar-line" style="--reserve:${reserve.toFixed(2)}em">`
        + `<div class="ff-bar" style="--p:${(it.fact.value / max).toFixed(4)}"></div>`
        + `<span class="ff-bar-value">${ctx.factHtml(it.fact)}</span></div></div>`;
    });
    return (p.title ? `<div class="ff-chart-title"${ctx.prop('title')}>${ctx.text(p.title)}</div>` : '')
      + `<div class="ff-bars ff-bars--${layout}">${rows.join('')}</div>`
      + (p.note ? `<p class="ff-chart-note"${ctx.prop('note')}>${ctx.text(p.note)}</p>` : '');
  },
};

export const donut = {
  type: 'donut',
  description: 'Donut showing a whole split into 2 to 6 parts, with a legend carrying the values. Checks that the % add up to 100.',
  props: {
    title: { type: 'text' },
    items: { type: 'array', desc: ITEMS_DESC },
    series: { type: 'series', desc: SERIES_DESC },
    center: { type: 'object', desc: '{ fact, label? } shown in the middle of the donut' },
    note: { type: 'text' },
  },
  render(p, ctx) {
    const items = ctx.items(p);
    if (!items.length || !ctx.checkUnits(items)) return '';
    if (items.some((it) => it.fact.value < 0)) {
      ctx.error('negative-value', 'A breakdown cannot contain negative values.');
      return '';
    }
    if (items.length > 6) ctx.warn('too-many-items', `${items.length} parts: past 6, group the smallest ones as "Other".`);
    if (items.length < 2) ctx.warn('too-few-items', 'A breakdown needs at least 2 parts.', 'For a single percentage, use big-number or pictogram.');

    const total = items.reduce((sum, it) => sum + it.fact.value, 0);
    const unit = items[0].fact.unit;
    if (unit === '%') {
      const fmt = (v) => formatValue(v, { locale: ctx.locale, unit: '%', decimals: Number.isInteger(v) ? 0 : 1 });
      if (Math.abs(total - 100) > 0.5) {
        ctx.error('parts-sum', `The parts add up to ${fmt(total)} instead of 100%.`, 'Check that no category is missing, or add an "Other" part.');
      } else {
        const shown = items.reduce((sum, it) => sum + roundForDisplay(it.fact.value, it.fact.decimals), 0);
        if (Math.abs(shown - 100) > 1e-6) {
          ctx.warn('rounded-sum', `Once rounded, the parts shown add up to ${fmt(shown)}.`, 'Show one decimal ("decimals": 1) or mention the rounding in "note".');
        }
      }
    }
    if (total <= 0) return '';

    const gap = items.length > 1 ? 0.7 : 0;
    let offset = 0;
    const arcs = items.map((it, i) => {
      const share = (it.fact.value / total) * 100;
      const len = Math.max(share - gap, 0);
      const arc = `<circle cx="50" cy="50" r="40" pathLength="100" fill="none" stroke="${ctx.color(i)}" stroke-width="17" `
        + `stroke-dasharray="${len.toFixed(3)} ${(100 - len).toFixed(3)}" stroke-dashoffset="${(-offset).toFixed(3)}"/>`;
      offset += share;
      return arc;
    });

    let center = '';
    if (p.center?.fact) {
      const fact = ctx.fact(p.center.fact);
      if (fact) {
        center = `<div class="ff-donut-center"><div class="ff-donut-center-value">${ctx.factHtml(fact)}</div>`
          + (p.center.label ? `<div class="ff-donut-center-label"${ctx.prop('center.label')}>${ctx.text(p.center.label)}</div>` : '')
          + '</div>';
      }
    }
    const legend = items.map((it, i) => `<li><i class="ff-swatch" style="background:${ctx.color(i)}"></i>`
      + `<span class="ff-legend-label">${ctx.text(it.label, { numbers: false })}</span>`
      + `<span class="ff-legend-value">${ctx.factHtml(it.fact)}</span></li>`);

    return (p.title ? `<div class="ff-chart-title"${ctx.prop('title')}>${ctx.text(p.title)}</div>` : '')
      + '<div class="ff-donut-wrap"><div class="ff-donut">'
      + `<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-90 50 50)">${arcs.join('')}</g></svg>${center}</div>`
      + `<ul class="ff-legend">${legend.join('')}</ul></div>`
      + (p.note ? `<p class="ff-chart-note"${ctx.prop('note')}>${ctx.text(p.note)}</p>` : '');
  },
};
