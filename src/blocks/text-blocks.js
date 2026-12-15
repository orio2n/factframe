import { escapeHtml } from '../text.js';

export const title = {
  type: 'title',
  description: 'Titre de slide, avec surtitre et sous-titre optionnels. Entoure un mot de **…** pour le passer en couleur d\'accent.',
  props: {
    kicker: { type: 'text', desc: 'surtitre court, affiché en capitales' },
    title: { type: 'text', required: true, desc: 'le titre, une phrase qui dit le message' },
    subtitle: { type: 'text', desc: 'une ou deux lignes de contexte' },
    size: { type: 'enum', values: ['xl', 'l', 'm'], desc: 'xl pour une couverture, l par défaut, m pour un titre de section' },
  },
  render(p, ctx) {
    return (p.kicker ? `<div class="ff-kicker">${ctx.text(p.kicker)}</div>` : '')
      + `<h1 class="ff-title ff-title--${p.size ?? 'l'}">${ctx.text(p.title)}</h1>`
      + (p.subtitle ? `<p class="ff-subtitle">${ctx.text(p.subtitle)}</p>` : '');
  },
};

export const text = {
  type: 'text',
  description: 'Paragraphe ou liste à puces. Les chiffres s\'écrivent {{id}}.',
  props: {
    text: { type: 'text', desc: 'le paragraphe' },
    items: { type: 'array', desc: 'liste de puces (chaînes)' },
    size: { type: 'enum', values: ['s', 'm', 'l'] },
    muted: { type: 'boolean', desc: 'texte en gris secondaire' },
  },
  render(p, ctx) {
    if (!p.text && !p.items) ctx.error('missing-prop', 'Le bloc text attend "text" ou "items".');
    const cls = `ff-text ff-text--${p.size ?? 'm'}${p.muted ? ' is-muted' : ''}`;
    return (p.text ? `<p class="${cls}">${ctx.text(p.text)}</p>` : '')
      + (Array.isArray(p.items)
        ? `<ul class="ff-list ${cls}">${p.items.map((it) => `<li>${ctx.text(it)}</li>`).join('')}</ul>`
        : '');
  },
};

export const callout = {
  type: 'callout',
  description: 'Encadré « à retenir » : une phrase forte, sur fond d\'accent ou de surface.',
  props: {
    label: { type: 'text', desc: 'petit intitulé, par ex. « À retenir »' },
    text: { type: 'text', required: true },
    tone: { type: 'enum', values: ['accent', 'surface'] },
  },
  render(p, ctx) {
    return `<div class="ff-callout ff-callout--${p.tone ?? 'accent'}">`
      + (p.label ? `<div class="ff-callout-label">${ctx.text(p.label)}</div>` : '')
      + `<div class="ff-callout-text">${ctx.text(p.text)}</div></div>`;
  },
};

export const quote = {
  type: 'quote',
  description: 'Citation. Si elle vient d\'un document, "source" la relie à une entrée de "sources".',
  props: {
    text: { type: 'text', required: true },
    author: { type: 'text' },
    role: { type: 'text' },
    source: { type: 'source', desc: 'identifiant de la source de la citation' },
  },
  render(p, ctx) {
    if (p.source) {
      if (ctx.hasSource(p.source)) ctx.useSource(p.source);
      else ctx.error('unknown-source', `La citation cite la source « ${p.source} », qui n'existe pas dans "sources".`);
    }
    const who = p.author
      ? `<div class="ff-quote-author">${ctx.text(p.author, { numbers: false })}${p.role ? `<span class="ff-quote-role">, ${ctx.text(p.role, { numbers: false })}</span>` : ''}</div>`
      : '';
    return `<figure class="ff-quote"><blockquote class="ff-quote-text">${ctx.text(p.text, { numbers: !p.source })}</blockquote>${who}</figure>`;
  },
};

export const steps = {
  type: 'steps',
  description: 'Processus en étapes numérotées (2 à 6 étapes).',
  props: {
    items: { type: 'array', required: true, desc: 'liste de { title, text? }' },
  },
  render(p, ctx) {
    const items = Array.isArray(p.items) ? p.items : [];
    if (items.length > 6) ctx.warn('too-many-items', `${items.length} étapes : au-delà de 6, le lecteur décroche.`, 'Regroupe des étapes ou découpe en deux slides.');
    return `<ol class="ff-steps">${items.map((it, i) => `<li class="ff-step">`
      + `<span class="ff-step-num">${i + 1}</span><div>`
      + `<div class="ff-step-title">${ctx.text(it.title)}</div>`
      + (it.text ? `<div class="ff-step-text">${ctx.text(it.text)}</div>` : '')
      + '</div></li>').join('')}</ol>`;
  },
};

export const timeline = {
  type: 'timeline',
  description: 'Frise chronologique verticale (dates, titres, textes courts).',
  props: {
    items: { type: 'array', required: true, desc: 'liste de { date, title, text? }' },
  },
  render(p, ctx) {
    const items = Array.isArray(p.items) ? p.items : [];
    if (items.length > 7) ctx.warn('too-many-items', `${items.length} jalons : au-delà de 7, la frise devient illisible.`, 'Garde les jalons qui portent le message.');
    const longest = Math.max(3, ...items.map((it) => String(it.date ?? '').length));
    return `<ol class="ff-timeline" style="--date-w:${(longest * 0.62 + 0.4).toFixed(2)}em">${items.map((it) => '<li class="ff-tl-item">'
      + `<div class="ff-tl-date">${ctx.text(it.date, { numbers: false })}</div><div class="ff-tl-axis"></div><div>`
      + `<div class="ff-tl-title">${ctx.text(it.title)}</div>`
      + (it.text ? `<div class="ff-tl-text">${ctx.text(it.text)}</div>` : '')
      + '</div></li>').join('')}</ol>`;
  },
};

export const sources = {
  type: 'sources',
  description: 'Liste complète des sources de l\'infographie (à placer sur la dernière slide d\'un carrousel).',
  props: {
    title: { type: 'text' },
  },
  render(p, ctx) {
    const list = ctx.allSources();
    if (!list.length) ctx.warn('no-sources', 'Le bloc sources est vide : la spec ne déclare aucune source.');
    const items = list.map(([, src], i) => {
      const meta = [src.publisher, src.date].filter(Boolean).map(escapeHtml).join(', ');
      const where = src.url ?? src.document ?? (src.file ? `fichier ${src.file}` : '');
      return `<li><span class="ff-src-num">${i + 1}.</span><span>`
        + `<span class="ff-src-title">${escapeHtml(src.title ?? '')}</span>${meta ? ` — ${meta}` : ''}`
        + (where ? `<br><span class="ff-src-where">${escapeHtml(where)}</span>` : '')
        + '</span></li>';
    });
    return `<div class="ff-sources-title">${ctx.text(p.title ?? 'Sources', { numbers: false })}</div>`
      + `<ol class="ff-sources-list">${items.join('')}</ol>`;
  },
};
