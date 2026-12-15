import { formatValue, roundForDisplay } from '../text.js';

const ITEMS_DESC = 'liste de { label, fact } — ou utilise "series"';
const SERIES_DESC = '{ source, labels: "A2:A6", values: "B2:B6", unit? } lu directement dans le fichier';

export const barChart = {
  type: 'bar-chart',
  description: 'Barres horizontales partant de zéro, valeur au bout de chaque barre. Pour comparer des quantités entre catégories.',
  props: {
    title: { type: 'text', desc: 'ce que mesure le graphique, unité comprise' },
    items: { type: 'array', desc: ITEMS_DESC },
    series: { type: 'series', desc: SERIES_DESC },
    highlight: { type: 'labels', desc: 'libellé (ou liste) à mettre en avant ; les autres barres passent en teinte atténuée' },
    sort: { type: 'enum', values: ['none', 'desc', 'asc'], desc: 'garde "none" pour des catégories ordonnées (tranches, jours…)' },
    max: { type: 'number', desc: 'valeur de la barre pleine (par défaut, la plus grande valeur)' },
    layout: { type: 'enum', values: ['stacked', 'inline'], desc: 'libellé au-dessus (stacked) ou à gauche (inline) de la barre' },
    note: { type: 'text', desc: 'note de lecture sous le graphique' },
  },
  render(p, ctx) {
    let items = ctx.items(p);
    if (!items.length || !ctx.checkUnits(items)) return '';
    if (items.some((it) => it.fact.value < 0)) {
      ctx.error('negative-value', 'Les barres négatives ne sont pas encore prises en charge.', 'Utilise un comparatif ou un texte pour une baisse.');
      return '';
    }
    if (items.length > 10) ctx.warn('too-many-items', `${items.length} barres : au-delà de 10, garde le top et regroupe le reste dans « Autres ».`);
    if (p.sort === 'desc') items = [...items].sort((a, b) => b.fact.value - a.fact.value);
    if (p.sort === 'asc') items = [...items].sort((a, b) => a.fact.value - b.fact.value);

    const dataMax = Math.max(...items.map((it) => it.fact.value));
    let max = p.max ?? dataMax;
    if (p.max != null && p.max < dataMax) {
      ctx.error('invalid-prop', `"max" (${p.max}) est plus petit que la plus grande valeur (${dataMax}) : des barres seraient coupées.`);
      max = dataMax;
    }
    if (max <= 0) max = 1;

    const highlight = new Set([].concat(p.highlight ?? []).map(String));
    for (const h of highlight) {
      if (!items.some((it) => it.label === h)) ctx.warn('unknown-highlight', `"highlight" cite « ${h} », qui n'est pas un libellé du graphique.`);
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
    return (p.title ? `<div class="ff-chart-title">${ctx.text(p.title)}</div>` : '')
      + `<div class="ff-bars ff-bars--${layout}">${rows.join('')}</div>`
      + (p.note ? `<p class="ff-chart-note">${ctx.text(p.note)}</p>` : '');
  },
};

export const donut = {
  type: 'donut',
  description: 'Anneau de répartition d\'un tout en 2 à 6 parts, avec légende chiffrée. Vérifie que les % font 100.',
  props: {
    title: { type: 'text' },
    items: { type: 'array', desc: ITEMS_DESC },
    series: { type: 'series', desc: SERIES_DESC },
    center: { type: 'object', desc: '{ fact, label? } affiché au centre de l\'anneau' },
    note: { type: 'text' },
  },
  render(p, ctx) {
    const items = ctx.items(p);
    if (!items.length || !ctx.checkUnits(items)) return '';
    if (items.some((it) => it.fact.value < 0)) {
      ctx.error('negative-value', 'Une répartition ne peut pas contenir de valeur négative.');
      return '';
    }
    if (items.length > 6) ctx.warn('too-many-items', `${items.length} parts : au-delà de 6, regroupe les plus petites dans « Autres ».`);
    if (items.length < 2) ctx.warn('too-few-items', 'Une répartition a besoin d\'au moins 2 parts.', 'Pour un seul pourcentage, utilise big-number ou pictogram.');

    const total = items.reduce((sum, it) => sum + it.fact.value, 0);
    const unit = items[0].fact.unit;
    if (unit === '%') {
      const fmt = (v) => formatValue(v, { locale: ctx.locale, unit: '%', decimals: Number.isInteger(v) ? 0 : 1 });
      if (Math.abs(total - 100) > 0.5) {
        ctx.error('parts-sum', `Les parts font ${fmt(total)} au lieu de 100 %.`, 'Vérifie qu\'aucune catégorie ne manque, ou ajoute une part « Autres ».');
      } else {
        const shown = items.reduce((sum, it) => sum + roundForDisplay(it.fact.value, it.fact.decimals), 0);
        if (Math.abs(shown - 100) > 1e-6) {
          ctx.warn('rounded-sum', `Une fois arrondies, les parts affichées font ${fmt(shown)}.`, 'Affiche une décimale ("decimals": 1) ou signale l\'arrondi dans "note".');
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
          + (p.center.label ? `<div class="ff-donut-center-label">${ctx.text(p.center.label)}</div>` : '')
          + '</div>';
      }
    }
    const legend = items.map((it, i) => `<li><i class="ff-swatch" style="background:${ctx.color(i)}"></i>`
      + `<span class="ff-legend-label">${ctx.text(it.label, { numbers: false })}</span>`
      + `<span class="ff-legend-value">${ctx.factHtml(it.fact)}</span></li>`);

    return (p.title ? `<div class="ff-chart-title">${ctx.text(p.title)}</div>` : '')
      + '<div class="ff-donut-wrap"><div class="ff-donut">'
      + `<svg viewBox="0 0 100 100" aria-hidden="true"><g transform="rotate(-90 50 50)">${arcs.join('')}</g></svg>${center}</div>`
      + `<ul class="ff-legend">${legend.join('')}</ul></div>`
      + (p.note ? `<p class="ff-chart-note">${ctx.text(p.note)}</p>` : '');
  },
};
