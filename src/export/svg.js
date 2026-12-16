// SVG export: one standalone file per slide, drawn from the scene read in the browser.
// Text stays text (one <text> per line), so the file can be edited in Figma, Illustrator or Inkscape.

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const n = (v) => String(Math.round(v * 100) / 100);

const paint = (c, attr) => {
  if (!c) return ` ${attr}="none"`;
  return ` ${attr}="#${c.hex}"${c.alpha < 1 ? ` ${attr}-opacity="${n(c.alpha)}"` : ''}`;
};

const FALLBACK = "'Segoe UI', Helvetica, Arial, sans-serif";

/** Outline of a box with its own radius at each corner (tl, tr, br, bl). */
function boxPath({ x, y, w, h }, [tl, tr, br, bl]) {
  return `M${n(x + tl)},${n(y)}H${n(x + w - tr)}${tr ? `A${n(tr)},${n(tr)} 0 0 1 ${n(x + w)},${n(y + tr)}` : ''}`
    + `V${n(y + h - br)}${br ? `A${n(br)},${n(br)} 0 0 1 ${n(x + w - br)},${n(y + h)}` : ''}`
    + `H${n(x + bl)}${bl ? `A${n(bl)},${n(bl)} 0 0 1 ${n(x)},${n(y + h - bl)}` : ''}`
    + `V${n(y + tl)}${tl ? `A${n(tl)},${n(tl)} 0 0 1 ${n(x + tl)},${n(y)}` : ''}Z`;
}

function shape(item, defs) {
  const stroke = item.stroke ? `${paint(item.stroke, 'stroke')} stroke-width="${n(item.strokeWidth)}"` : '';
  const opacity = item.opacity != null && item.opacity < 1 ? ` opacity="${n(item.opacity)}"` : '';
  let fill = paint(item.fill, 'fill');
  if (item.part) {
    const id = `ff-split-${defs.length + 1}`;
    const at = n(item.part.fraction * 100);
    defs.push(`<linearGradient id="${id}" x1="0" x2="1" y1="0" y2="0">`
      + `<stop offset="${at}%" stop-color="#${item.part.fill.hex}"/><stop offset="${at}%" stop-color="#${item.fill.hex}"/></linearGradient>`);
    fill = ` fill="url(#${id})"`;
  }
  switch (item.type) {
    case 'ellipse':
      return `<ellipse cx="${n(item.x + item.w / 2)}" cy="${n(item.y + item.h / 2)}" rx="${n(item.w / 2)}" ry="${n(item.h / 2)}"${fill}${stroke}${opacity}/>`;
    case 'box': {
      const radii = item.radii ?? [0, 0, 0, 0];
      if (radii.every((r) => r === radii[0])) {
        const rx = radii[0] ? ` rx="${n(radii[0])}"` : '';
        return `<rect x="${n(item.x)}" y="${n(item.y)}" width="${n(item.w)}" height="${n(item.h)}"${rx}${fill}${stroke}${opacity}/>`;
      }
      return `<path d="${boxPath(item, radii)}"${fill}${stroke}${opacity}/>`;
    }
    case 'line':
      return `<line x1="${n(item.x1)}" y1="${n(item.y1)}" x2="${n(item.x2)}" y2="${n(item.y2)}"${stroke}/>`;
    case 'arc': {
      if (item.sweep >= 359.99) {
        return `<circle cx="${n(item.cx)}" cy="${n(item.cy)}" r="${n(item.r)}" fill="none"${paint(item.color, 'stroke')} stroke-width="${n(item.width)}"/>`;
      }
      const at = (deg) => [item.cx + item.r * Math.cos((deg * Math.PI) / 180), item.cy + item.r * Math.sin((deg * Math.PI) / 180)];
      const [x1, y1] = at(item.start);
      const [x2, y2] = at(item.start + item.sweep);
      return `<path d="M${n(x1)},${n(y1)}A${n(item.r)},${n(item.r)} 0 ${item.sweep > 180 ? 1 : 0} 1 ${n(x2)},${n(y2)}" fill="none"`
        + `${paint(item.color, 'stroke')} stroke-width="${n(item.width)}"${opacity}/>`;
    }
    case 'path': {
      const d = item.segments.map((s) => `${s.c}${(s.p ?? []).map(n).join(',')}`).join('');
      const ends = item.stroke ? ` stroke-linecap="${item.cap ?? 'round'}" stroke-linejoin="${item.join ?? 'round'}"` : '';
      return `<path d="${d}"${fill}${stroke}${ends}${opacity}/>`;
    }
    case 'image':
      return `<image href="${esc(item.src)}" x="${n(item.x)}" y="${n(item.y)}" width="${n(item.w)}" height="${n(item.h)}" preserveAspectRatio="xMidYMid meet"/>`;
    default:
      return '';
  }
}

// Numeric variants (tabular figures) and variation settings (optical size) change glyph widths.
const fontStyle = (r) => {
  const css = [r.numeric ? `font-variant-numeric:${r.numeric}` : '', r.variation ? `font-variation-settings:${r.variation}` : ''].filter(Boolean);
  return css.length ? ` style="${esc(css.join(';'))}"` : '';
};

function text(item) {
  const lines = item.lines.map((line) => {
    const spans = line.runs.map((r) => `<tspan x="${n(r.x)}" font-family="'${esc(r.family)}', ${FALLBACK}" font-size="${n(r.size)}"`
      + ` font-weight="${r.weight}"${r.italic ? ' font-style="italic"' : ''}${paint(r.color, 'fill')}`
      + `${r.letterSpacing ? ` letter-spacing="${n(r.letterSpacing)}"` : ''}${fontStyle(r)}>${esc(r.text)}</tspan>`);
    return `<text y="${n(line.baseline)}" xml:space="preserve">${spans.join('')}</text>`;
  });
  return `<g class="${esc(item.role)}">${lines.join('')}</g>`;
}

/** The @font-face rules of the compiled page for the families a slide uses. */
export function fontFacesFor(html, families) {
  const wanted = new Set(families);
  return [...html.matchAll(/@font-face\{font-family:'([^']+)';[^}]*\}/g)]
    .filter(([, family]) => wanted.has(family))
    .map(([rule]) => rule)
    .join('\n');
}

export function sceneToSvg(slide, { title = '', fontCss = '' } = {}) {
  const defs = [];
  const body = slide.items.map((item) => (item.type === 'text' ? text(item) : shape(item, defs))).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${n(slide.width)}" height="${n(slide.height)}" viewBox="0 0 ${n(slide.width)} ${n(slide.height)}">
<title>${esc(title)}</title>
${fontCss ? `<style>${fontCss}</style>\n` : ''}${defs.length ? `<defs>${defs.join('')}</defs>\n` : ''}<rect width="100%" height="100%"${paint(slide.background, 'fill')}/>
${body}
</svg>
`;
}

export const sceneFamilies = (slide) => [...new Set(slide.items.filter((i) => i.type === 'text').flatMap((t) => t.lines.flatMap((l) => l.runs.map((r) => r.family))))];
