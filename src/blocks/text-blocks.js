import { didYouMean } from '../suggest.js';
import { escapeHtml } from '../text.js';

export const title = {
  type: 'title',
  description: 'Slide title, with optional kicker and subtitle. Wrap a word in **…** to color it with the accent.',
  props: {
    kicker: { type: 'text', desc: 'short line above the title, shown in capitals' },
    title: { type: 'text', required: true, desc: 'the title: a sentence that states the message' },
    subtitle: { type: 'text', desc: 'one or two lines of context' },
    size: { type: 'enum', values: ['xl', 'l', 'm'], desc: 'xl for a cover, l by default, m for a section title' },
  },
  render(p, ctx) {
    return (p.kicker ? `<div class="ff-kicker"${ctx.prop('kicker')}>${ctx.text(p.kicker)}</div>` : '')
      + `<h1 class="ff-title ff-title--${p.size ?? 'l'}"${ctx.prop('title')}>${ctx.text(p.title)}</h1>`
      + (p.subtitle ? `<p class="ff-subtitle"${ctx.prop('subtitle')}>${ctx.text(p.subtitle)}</p>` : '');
  },
};

export const text = {
  type: 'text',
  description: 'Paragraph or bullet list. Figures are written {{id}}.',
  props: {
    text: { type: 'text', desc: 'the paragraph' },
    items: { type: 'array', desc: 'bullet points: strings, or { text, icon } for an icon instead of the bullet' },
    size: { type: 'enum', values: ['s', 'm', 'l'] },
    muted: { type: 'boolean', desc: 'secondary grey text' },
  },
  render(p, ctx) {
    if (!p.text && !p.items) ctx.error('missing-prop', 'The text block needs "text" or "items".');
    const cls = `ff-text ff-text--${p.size ?? 'm'}${p.muted ? ' is-muted' : ''}`;
    return (p.text ? `<p class="${cls}"${ctx.prop('text')}>${ctx.text(p.text)}</p>` : '')
      + (Array.isArray(p.items)
        ? `<ul class="ff-list ${cls}">${p.items.map((it, i) => (it && typeof it === 'object'
          ? `<li class="has-icon"><span class="ff-li-icon">${ctx.icon(it.icon)}</span><span${ctx.prop(`items.${i}.text`)}>${ctx.text(it.text)}</span></li>`
          : `<li><i class="ff-bullet"></i><span${ctx.prop(`items.${i}`)}>${ctx.text(it)}</span></li>`)).join('')}</ul>`
        : '');
  },
};

export const callout = {
  type: 'callout',
  description: 'Key takeaway box: one strong sentence, on an accent or surface background.',
  props: {
    label: { type: 'text', desc: 'small heading, e.g. "Key takeaway"' },
    text: { type: 'text', required: true },
    tone: { type: 'enum', values: ['accent', 'surface'] },
    icon: { type: 'icon', desc: 'icon at the left of the box' },
  },
  render(p, ctx) {
    const body = (p.label ? `<div class="ff-callout-label"${ctx.prop('label')}>${ctx.text(p.label)}</div>` : '')
      + `<div class="ff-callout-text"${ctx.prop('text')}>${ctx.text(p.text)}</div>`;
    return `<div class="ff-callout ff-callout--${p.tone ?? 'accent'}${p.icon ? ' has-icon' : ''}">`
      + (p.icon ? `<span class="ff-callout-icon">${ctx.icon(p.icon)}</span><div>${body}</div>` : body)
      + '</div>';
  },
};

export const quote = {
  type: 'quote',
  description: 'Quotation. When it comes from a document, "source" links it to an entry of "sources".',
  props: {
    text: { type: 'text', required: true },
    author: { type: 'text' },
    role: { type: 'text' },
    source: { type: 'source', desc: 'id of the source of the quote' },
  },
  render(p, ctx) {
    if (p.source) {
      if (ctx.hasSource(p.source)) ctx.useSource(p.source);
      else ctx.error('unknown-source', `The quote cites source "${p.source}", which is not in "sources".`, didYouMean(p.source, ctx.allSources().map(([id]) => id)).trim() || undefined);
    }
    const who = p.author
      ? `<div class="ff-quote-author"><span${ctx.prop('author')}>${ctx.text(p.author, { numbers: false })}</span>${p.role ? `<span class="ff-quote-role">, <span${ctx.prop('role')}>${ctx.text(p.role, { numbers: false })}</span></span>` : ''}</div>`
      : '';
    return `<figure class="ff-quote"><blockquote class="ff-quote-text"${ctx.prop('text')}>${ctx.text(p.text, { numbers: !p.source })}</blockquote>${who}</figure>`;
  },
};

export const steps = {
  type: 'steps',
  description: 'Numbered process (2 to 6 steps).',
  props: {
    items: { type: 'array', required: true, desc: 'list of { title, text?, icon? } (an icon replaces the step number)' },
  },
  render(p, ctx) {
    const items = Array.isArray(p.items) ? p.items : [];
    if (items.length > 6) ctx.warn('too-many-items', `${items.length} steps: past 6, readers drop off.`, 'Merge steps or split them over two slides.');
    return `<ol class="ff-steps">${items.map((it, i) => '<li class="ff-step">'
      + `<span class="ff-step-num">${it.icon ? ctx.icon(it.icon) : i + 1}</span><div>`
      + `<div class="ff-step-title"${ctx.prop(`items.${i}.title`)}>${ctx.text(it.title)}</div>`
      + (it.text ? `<div class="ff-step-text"${ctx.prop(`items.${i}.text`)}>${ctx.text(it.text)}</div>` : '')
      + '</div></li>').join('')}</ol>`;
  },
};

export const timeline = {
  type: 'timeline',
  description: 'Vertical timeline (dates, titles, short texts).',
  props: {
    items: { type: 'array', required: true, desc: 'list of { date, title, text? }' },
  },
  render(p, ctx) {
    const items = Array.isArray(p.items) ? p.items : [];
    if (items.length > 7) ctx.warn('too-many-items', `${items.length} milestones: past 7, the timeline becomes unreadable.`, 'Keep the milestones that carry the message.');
    const longest = Math.max(3, ...items.map((it) => String(it.date ?? '').length));
    return `<ol class="ff-timeline" style="--date-w:${(longest * 0.62 + 0.4).toFixed(2)}em">${items.map((it, i) => '<li class="ff-tl-item">'
      + `<div class="ff-tl-date"${ctx.prop(`items.${i}.date`)}>${ctx.text(it.date, { numbers: false })}</div><div class="ff-tl-axis">${i < items.length - 1 ? '<i class="ff-tl-line"></i>' : ''}<i class="ff-tl-dot"></i></div><div>`
      + `<div class="ff-tl-title"${ctx.prop(`items.${i}.title`)}>${ctx.text(it.title)}</div>`
      + (it.text ? `<div class="ff-tl-text"${ctx.prop(`items.${i}.text`)}>${ctx.text(it.text)}</div>` : '')
      + '</div></li>').join('')}</ol>`;
  },
};

export const sources = {
  type: 'sources',
  description: 'Full list of the infographic\'s sources (put it on the last slide of a carousel).',
  props: {
    title: { type: 'text' },
  },
  render(p, ctx) {
    const list = ctx.allSources();
    if (!list.length) ctx.warn('no-sources', 'The sources block is empty: the spec declares no sources.');
    const items = list.map(([, src], i) => {
      const meta = [src.publisher, src.date].filter(Boolean).map(escapeHtml).join(', ');
      const where = src.url ?? src.document ?? (src.file ? src.file : '');
      return `<li><span class="ff-src-num">${i + 1}.</span><span>`
        + `<span class="ff-src-title">${escapeHtml(src.title ?? '')}</span>${meta ? ` — ${meta}` : ''}`
        + (where ? `<br><span class="ff-src-where">${escapeHtml(where)}</span>` : '')
        + '</span></li>';
    });
    return `<div class="ff-sources-title"${ctx.prop('title')}>${ctx.text(p.title ?? 'Sources', { numbers: false })}</div>`
      + `<ol class="ff-sources-list">${items.join('')}</ol>`;
  },
};
