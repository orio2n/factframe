export const bigNumber = {
  type: 'big-number',
  description: 'One key figure, very large, with the sentence that explains it. One per slide.',
  props: {
    fact: { type: 'fact', required: true, desc: 'fact id (or { source, cell })' },
    label: { type: 'text', desc: 'what the figure measures; defaults to the fact\'s "label"' },
    context: { type: 'text', desc: 'a smaller line of context' },
    icon: { type: 'icon', desc: 'icon shown above the figure (see "factframe icons")' },
  },
  render(p, ctx) {
    const fact = ctx.fact(p.fact);
    if (!fact) return '';
    const label = p.label ?? fact.label;
    return (p.icon ? `<div class="ff-big-icon">${ctx.icon(p.icon)}</div>` : '')
      + `<div class="ff-big-value">${ctx.factHtml(fact)}</div>`
      + (label ? `<div class="ff-big-label"${ctx.prop('label')}>${ctx.text(label)}</div>` : '')
      + (p.context ? `<p class="ff-big-context"${ctx.prop('context')}>${ctx.text(p.context)}</p>` : '');
  },
};

export const statGrid = {
  type: 'stat-grid',
  description: 'Grid of 2 to 6 key figures with their labels.',
  props: {
    items: { type: 'array', required: true, desc: 'list of { fact, label?, icon? }' },
    columns: { type: 'number', desc: 'number of columns (default 2, or 3 for three figures)' },
  },
  render(p, ctx) {
    const items = (Array.isArray(p.items) ? p.items : []).map((it, index) => ({ ...it, index, fact: ctx.fact(it.fact) })).filter((it) => it.fact);
    if (items.length > 6) ctx.warn('too-many-items', `${items.length} figures in the grid: past 6, none stands out.`, 'Keep the figures that carry the message.');
    const columns = p.columns ?? (items.length === 3 ? 3 : items.length === 1 ? 1 : 2);
    return `<div class="ff-stats" style="--cols:${columns}">${items.map((it) => '<div class="ff-stat">'
      + (it.icon ? `<div class="ff-stat-icon">${ctx.icon(it.icon)}</div>` : '')
      + `<div class="ff-stat-value">${ctx.factHtml(it.fact)}</div>`
      + `<div class="ff-stat-label"${ctx.prop(`items.${it.index}.label`)}>${ctx.text(it.label ?? it.fact.label ?? '')}</div></div>`).join('')}</div>`;
  },
};

export const comparison = {
  type: 'comparison',
  description: 'Side-by-side comparison (A vs B, before/after). Each side: { title, fact?, text?, icon? }.',
  props: {
    left: { type: 'object', required: true, desc: '{ title, fact?, text?, icon? }' },
    right: { type: 'object', required: true, desc: '{ title, fact?, text?, icon? }' },
    vs: { type: 'text', desc: 'word between the two columns (default "vs")' },
    highlight: { type: 'enum', values: ['left', 'right', 'none'] },
  },
  render(p, ctx) {
    const side = (s, key) => {
      if (!s || typeof s !== 'object') return '';
      const fact = s.fact ? ctx.fact(s.fact) : null;
      return `<div class="ff-compare-card${p.highlight === key ? ' is-hi' : ''}">`
        + (s.icon ? `<div class="ff-compare-icon">${ctx.icon(s.icon)}</div>` : '')
        + (s.title ? `<div class="ff-compare-title"${ctx.prop(`${key}.title`)}>${ctx.text(s.title, { numbers: false })}</div>` : '')
        + (fact ? `<div class="ff-compare-value">${ctx.factHtml(fact)}</div>` : '')
        + (s.text ? `<div class="ff-compare-text"${ctx.prop(`${key}.text`)}>${ctx.text(s.text)}</div>` : '')
        + '</div>';
    };
    const l = p.left?.fact ? ctx.fact(p.left.fact) : null;
    const r = p.right?.fact ? ctx.fact(p.right.fact) : null;
    if (l && r && (l.unit ?? '') !== (r.unit ?? '')) {
      ctx.warn('mixed-units', `The two sides do not share a unit (${l.unit || 'no unit'} / ${r.unit || 'no unit'}).`, 'Only compare figures of the same kind.');
    }
    return `<div class="ff-compare">${side(p.left, 'left')}<div class="ff-compare-vs"${ctx.prop('vs')}>${ctx.text(p.vs ?? 'vs', { numbers: false })}</div>${side(p.right, 'right')}</div>`;
  },
};

export const pictogram = {
  type: 'pictogram',
  description: 'Grid of dots filled to a proportion ("54 people out of 100"). Speaks louder than a bare percentage.',
  props: {
    fact: { type: 'fact', required: true, desc: 'a percentage, or a count to compare with "of"' },
    of: { type: 'number', desc: 'the reference total when the figure is not a % (e.g. 3 out of 10)' },
    dots: { type: 'enum', values: [10, 20, 50, 100], desc: 'number of dots drawn (100 by default for a %)' },
    label: { type: 'text' },
  },
  render(p, ctx) {
    const fact = ctx.fact(p.fact);
    if (!fact?.ok) return '';
    const of = p.of ?? (fact.unit === '%' ? 100 : null);
    if (!of) {
      ctx.error('missing-prop', 'This figure is not a percentage: set "of" (the reference total).');
      return '';
    }
    const ratio = fact.value / of;
    if (ratio < 0 || ratio > 1) {
      ctx.error('out-of-range', `The pictogram cannot show ${fact.display} out of ${of}.`);
      return '';
    }
    const dots = p.dots ?? (of <= 20 ? of : 100);
    const filled = ratio * dots;
    const cells = Array.from({ length: dots }, (_, i) => {
      const fill = Math.max(0, Math.min(1, filled - i));
      return `<i class="ff-dot" style="--fill:${(fill * 100).toFixed(1)}%"></i>`;
    });
    const cols = dots <= 20 ? Math.min(dots, 10) : 10;
    const row = dots <= 20;
    const label = p.label ?? fact.label;
    return `<div class="ff-picto${row ? ' ff-picto--row' : ''}">`
      + `<div class="ff-dots" style="--cols:${cols}" role="img" aria-label="${fact.display}">${cells.join('')}</div>`
      + `<div class="ff-picto-text"><div class="ff-picto-value">${ctx.factHtml(fact)}</div>`
      + (label ? `<div class="ff-picto-label"${ctx.prop('label')}>${ctx.text(label)}</div>` : '')
      + '</div></div>';
  },
};
