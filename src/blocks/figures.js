export const bigNumber = {
  type: 'big-number',
  description: 'Un chiffre clé en très grand, avec sa phrase d\'explication. Un seul par slide.',
  props: {
    fact: { type: 'fact', required: true, desc: 'identifiant du chiffre (ou { source, cell })' },
    label: { type: 'text', desc: 'ce que mesure le chiffre ; par défaut le "label" du chiffre' },
    context: { type: 'text', desc: 'phrase de contexte, en plus petit' },
  },
  render(p, ctx) {
    const fact = ctx.fact(p.fact);
    if (!fact) return '';
    const label = p.label ?? fact.label;
    return `<div class="ff-big-value">${ctx.factHtml(fact)}</div>`
      + (label ? `<div class="ff-big-label">${ctx.text(label)}</div>` : '')
      + (p.context ? `<p class="ff-big-context">${ctx.text(p.context)}</p>` : '');
  },
};

export const statGrid = {
  type: 'stat-grid',
  description: 'Grille de 2 à 6 chiffres clés avec leur libellé.',
  props: {
    items: { type: 'array', required: true, desc: 'liste de { fact, label? }' },
    columns: { type: 'number', desc: 'nombre de colonnes (par défaut 2, ou 3 pour 3 chiffres)' },
  },
  render(p, ctx) {
    const items = (Array.isArray(p.items) ? p.items : []).map((it) => ({ ...it, fact: ctx.fact(it.fact) })).filter((it) => it.fact);
    if (items.length > 6) ctx.warn('too-many-items', `${items.length} chiffres dans la grille : au-delà de 6, aucun ne ressort.`, 'Garde les chiffres qui portent le message.');
    const columns = p.columns ?? (items.length === 3 ? 3 : items.length === 1 ? 1 : 2);
    return `<div class="ff-stats" style="--cols:${columns}">${items.map((it) => '<div class="ff-stat">'
      + `<div class="ff-stat-value">${ctx.factHtml(it.fact)}</div>`
      + `<div class="ff-stat-label">${ctx.text(it.label ?? it.fact.label ?? '')}</div></div>`).join('')}</div>`;
  },
};

export const comparison = {
  type: 'comparison',
  description: 'Comparatif côte à côte (A vs B, avant/après). Chaque côté : { title, fact?, text? }.',
  props: {
    left: { type: 'object', required: true, desc: '{ title, fact?, text? }' },
    right: { type: 'object', required: true, desc: '{ title, fact?, text? }' },
    vs: { type: 'text', desc: 'mot entre les deux colonnes (par défaut « vs »)' },
    highlight: { type: 'enum', values: ['left', 'right', 'none'] },
  },
  render(p, ctx) {
    const side = (s, key) => {
      if (!s || typeof s !== 'object') return '';
      const fact = s.fact ? ctx.fact(s.fact) : null;
      return `<div class="ff-compare-card${p.highlight === key ? ' is-hi' : ''}">`
        + (s.title ? `<div class="ff-compare-title">${ctx.text(s.title, { numbers: false })}</div>` : '')
        + (fact ? `<div class="ff-compare-value">${ctx.factHtml(fact)}</div>` : '')
        + (s.text ? `<div class="ff-compare-text">${ctx.text(s.text)}</div>` : '')
        + '</div>';
    };
    const l = p.left?.fact ? ctx.fact(p.left.fact) : null;
    const r = p.right?.fact ? ctx.fact(p.right.fact) : null;
    if (l && r && (l.unit ?? '') !== (r.unit ?? '')) {
      ctx.warn('mixed-units', `Les deux côtés n'ont pas la même unité (${l.unit || 'sans unité'} / ${r.unit || 'sans unité'}).`, 'On ne compare que des chiffres de même nature.');
    }
    return `<div class="ff-compare">${side(p.left, 'left')}<div class="ff-compare-vs">${ctx.text(p.vs ?? 'vs', { numbers: false })}</div>${side(p.right, 'right')}</div>`;
  },
};

export const pictogram = {
  type: 'pictogram',
  description: 'Grille de points remplie selon une proportion (« 54 salariés sur 100 »). Parle mieux qu\'un pourcentage seul.',
  props: {
    fact: { type: 'fact', required: true, desc: 'un pourcentage, ou un nombre à rapporter à "of"' },
    of: { type: 'number', desc: 'le total de référence si le chiffre n\'est pas un % (ex. 3 sur 10)' },
    dots: { type: 'enum', values: [10, 20, 50, 100], desc: 'nombre de points dessinés (100 par défaut pour un %)' },
    label: { type: 'text' },
  },
  render(p, ctx) {
    const fact = ctx.fact(p.fact);
    if (!fact?.ok) return '';
    const of = p.of ?? (fact.unit === '%' ? 100 : null);
    if (!of) {
      ctx.error('missing-prop', 'Ce chiffre n\'est pas un pourcentage : indique "of" (le total de référence).');
      return '';
    }
    const ratio = fact.value / of;
    if (ratio < 0 || ratio > 1) {
      ctx.error('out-of-range', `Le pictogramme ne peut pas montrer ${fact.display} sur ${of}.`);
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
      + (label ? `<div class="ff-picto-label">${ctx.text(label)}</div>` : '')
      + '</div></div>';
  },
};
