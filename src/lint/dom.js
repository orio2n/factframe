/**
 * Checks that need the rendered page. This function runs inside the browser
 * (page.evaluate), so it must stay self-contained: no imports, no closures.
 * Returns issues in the same shape as the static linter.
 */
export function domChecks({ minFontPx, maxWords }) {
  const issues = [];
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });

  // Normalize any CSS color to [r, g, b, a] through the canvas.
  const rgba = (color) => {
    g.clearRect(0, 0, 1, 1);
    g.fillStyle = '#000';
    g.fillStyle = color;
    g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const luminance = ([r, gr, b]) => {
    const f = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(r) + 0.7152 * f(gr) + 0.0722 * f(b);
  };
  const contrast = (a, b) => {
    const [l1, l2] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (l1 + 0.05) / (l2 + 0.05);
  };
  const backgroundOf = (el) => {
    const layers = [];
    for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
      const c = rgba(getComputedStyle(e).backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let out = [255, 255, 255];
    for (let i = layers.length - 1; i >= 0; i -= 1) {
      const [r, gr, b, a] = layers[i];
      out = [r * a + out[0] * (1 - a), gr * a + out[1] * (1 - a), b * a + out[2] * (1 - a)];
    }
    return out;
  };
  const blockOf = (el) => {
    const b = el.closest('.ff-block');
    return b ? { block: Number(b.dataset.block), type: b.dataset.type } : {};
  };
  const ownText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());

  document.querySelectorAll('.ff-slide').forEach((slide) => {
    const s = Number(slide.dataset.slide);
    const content = slide.querySelector('.ff-content');
    const cr = content.getBoundingClientRect();

    // 1. Vertical overflow: blocks that do not fit in the slide.
    const blocks = [...content.querySelectorAll(':scope > .ff-block')];
    let top = cr.top;
    let bottom = cr.bottom;
    for (const b of blocks) {
      const r = b.getBoundingClientRect();
      top = Math.min(top, r.top);
      bottom = Math.max(bottom, r.bottom);
    }
    const over = Math.round((cr.top - top) + (bottom - cr.bottom));
    if (over > 1) {
      const culprit = blocks.find((b) => b.getBoundingClientRect().bottom > cr.bottom + 1) ?? blocks[blocks.length - 1];
      issues.push({
        level: 'error', code: 'overflow', slide: s, ...blockOf(culprit),
        message: `The content overflows the slide by ${over} px.`,
        hint: 'Shorten the texts, remove a block or spread the content over two slides.',
      });
    }

    // 2. Horizontal overflow: text running past the slide margins.
    const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const reportedX = new Set();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim()) continue;
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      if (r.width && (r.right > cr.right + 1 || r.left < cr.left - 1)) {
        const where = blockOf(node.parentElement);
        const key = `${where.block}`;
        if (reportedX.has(key)) continue;
        reportedX.add(key);
        issues.push({
          level: 'error', code: 'overflow-x', slide: s, ...where,
          message: `The text "${node.textContent.trim().slice(0, 40)}" runs past the margin by ${Math.round(Math.max(r.right - cr.right, cr.left - r.left))} px.`,
          hint: 'Shorten the label or break the long words.',
        });
      }
    }

    // 3. Contrast and font size of every element that carries text.
    let smallest = null;
    const reportedContrast = new Set();
    for (const el of slide.querySelectorAll('*')) {
      if (!ownText(el)) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') continue;
      const size = parseFloat(cs.fontSize);
      if (size < minFontPx && (!smallest || size < smallest.size)) smallest = { size, el };
      const fg = rgba(cs.color);
      const ratio = contrast(fg, backgroundOf(el));
      const weight = Number(cs.fontWeight) || 400;
      const large = size >= 24 || (size >= 18.66 && weight >= 700);
      const needed = large ? 3 : 4.5;
      if (ratio < needed) {
        const where = blockOf(el);
        const key = `${where.block ?? 'footer'}:${ratio.toFixed(1)}`;
        if (reportedContrast.has(key)) continue;
        reportedContrast.add(key);
        issues.push({
          level: 'error', code: 'contrast', slide: s, ...where,
          message: `Contrast too low (${ratio.toFixed(2)}:1, minimum ${needed}:1) for "${el.textContent.trim().slice(0, 40)}".`,
          hint: 'Darken the text or lighten the background (brand kit colors).',
        });
      }
    }
    if (smallest) {
      issues.push({
        level: 'warning', code: 'font-too-small', slide: s, ...blockOf(smallest.el),
        message: `${Math.round(smallest.size)} px text ("${smallest.el.textContent.trim().slice(0, 30)}"): unreadable once scaled down on a phone (minimum ${minFontPx} px for this format).`,
        hint: 'Enlarge this text or remove it.',
      });
    }

    // 4. Chart labels drawn over each other (e.g. two line ends at the same height).
    for (const b of blocks) {
      const labels = [...b.querySelectorAll('[data-label]')].map((el) => ({ el, r: el.getBoundingClientRect() }));
      let pair = null;
      for (let i = 0; i < labels.length && !pair; i += 1) {
        for (let j = i + 1; j < labels.length; j += 1) {
          const [a, c] = [labels[i].r, labels[j].r];
          const w = Math.min(a.right, c.right) - Math.max(a.left, c.left);
          const h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
          if (w > 1 && h > 1) {
            pair = [labels[i].el, labels[j].el];
            break;
          }
        }
      }
      if (pair) {
        issues.push({
          level: 'warning', code: 'label-overlap', slide: s, ...blockOf(b),
          message: `Labels overlap: "${pair[0].textContent.trim()}" and "${pair[1].textContent.trim()}".`,
          hint: 'Print fewer values ("show": "last"), shorten the labels or make the chart taller ("height": "l").',
        });
      }
    }

    // 5. Density: too many words on one slide (the list of sources does not count).
    const words = [...content.querySelectorAll(':scope > .ff-block:not(.ff-block--sources)')]
      .reduce((n, b) => n + b.innerText.split(/\s+/).filter(Boolean).length, 0);
    if (words > maxWords) {
      issues.push({
        level: 'warning', code: 'too-many-words', slide: s,
        message: `${words} words on the slide (guideline: at most ${maxWords} for this format).`,
        hint: 'One idea per slide: cut the text or add a slide.',
      });
    }
  });

  return issues;
}
