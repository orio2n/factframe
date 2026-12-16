/**
 * Reads the laid-out slides back from the browser as a list of simple drawing items
 * (boxes, lines, arcs, polylines, images, text), in slide pixels. The SVG and PowerPoint
 * exports are drawn from this scene, so they match the PNG.
 *
 * Runs inside the page (page.evaluate): keep it self-contained, no imports, no closures.
 */
export function extractScene() {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');

  const color = (css) => {
    if (!css || css === 'none' || css === 'transparent') return null;
    g.fillStyle = '#000000';
    g.fillStyle = css;
    const v = g.fillStyle;
    if (v.startsWith('#')) return { hex: v.slice(1).toUpperCase(), alpha: 1 };
    const m = /rgba?\(([^)]+)\)/.exec(v);
    if (!m) return null;
    const [r, gr, b, a = '1'] = m[1].split(',').map((s) => s.trim());
    const alpha = Number(a);
    if (alpha === 0) return null;
    return { hex: [r, gr, b].map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase(), alpha };
  };
  const px = (v) => parseFloat(v) || 0;
  const round = (v) => Math.round(v * 100) / 100;

  const radius = (value, w, h) => {
    const first = String(value).split(' ')[0];
    const r = first.endsWith('%') ? (parseFloat(first) / 100) * Math.min(w, h) : px(first);
    return Math.min(r, w / 2, h / 2);
  };

  const family = (cssFamily) => cssFamily.split(',')[0].trim().replace(/^["']|["']$/g, '');
  const ascentCache = new Map();
  const ascent = (cs) => {
    const font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if (!ascentCache.has(font)) {
      g.font = font;
      ascentCache.set(font, g.measureText('Hg').fontBoundingBoxAscent);
    }
    return ascentCache.get(font);
  };

  // Shadows used as rings: "rgb(…) 0px 0px 0px 3px [inset]".
  const rings = (value) => {
    if (!value || value === 'none') return [];
    return value.split(/,(?![^(]*\))/).map((part) => {
      const c = /(rgba?\([^)]*\)|#[0-9a-f]+)/i.exec(part)?.[1];
      const nums = part.replace(/(rgba?\([^)]*\))/i, '').match(/-?[\d.]+px/g)?.map(px) ?? [];
      const [dx = 0, dy = 0, blur = 0, spread = 0] = nums;
      return { color: color(c), spread, inset: /inset/.test(part), plain: dx === 0 && dy === 0 && blur === 0 };
    }).filter((s) => s.color && s.plain && s.spread > 0);
  };


  /**
   * Any SVG path as absolute segments M, L, C (cubic) and Z: relative commands, H/V, S, Q/T and arcs
   * are converted, so the exports only need straight lines and cubic curves.
   */
  const pathSegments = (d) => {
    const out = [];
    let i = 0;
    const skip = () => { while (i < d.length && /[\s,]/.test(d[i])) i += 1; };
    const number = () => {
      skip();
      const m = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(i));
      if (!m) return null;
      i += m[0].length;
      return Number(m[0]);
    };
    const flag = () => {
      skip();
      const c = d[i];
      i += 1;
      return c === '1';
    };
    let x = 0; let y = 0; let sx = 0; let sy = 0; let cmd = '';
    let lastC = null; // last cubic control point, for S
    let lastQ = null; // last quadratic control point, for T
    const cubic = (x1, y1, x2, y2, ex, ey) => {
      out.push({ c: 'C', p: [x1, y1, x2, y2, ex, ey] });
      lastC = [x2, y2];
      x = ex; y = ey;
    };
    const quad = (qx, qy, ex, ey) => {
      cubic(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), ex + (2 / 3) * (qx - ex), ey + (2 / 3) * (qy - ey), ex, ey);
      lastQ = [qx, qy];
    };
    const arc = (rx, ry, phi, large, sweep, ex, ey) => {
      if (!rx || !ry || (x === ex && y === ey)) {
        out.push({ c: 'L', p: [ex, ey] });
        x = ex; y = ey;
        return;
      }
      rx = Math.abs(rx); ry = Math.abs(ry);
      const r = (phi * Math.PI) / 180;
      const cos = Math.cos(r); const sin = Math.sin(r);
      const dx = (x - ex) / 2; const dy = (y - ey) / 2;
      const x1 = cos * dx + sin * dy; const y1 = -sin * dx + cos * dy;
      const lambda = (x1 * x1) / (rx * rx) + (y1 * y1) / (ry * ry);
      if (lambda > 1) { rx *= Math.sqrt(lambda); ry *= Math.sqrt(lambda); }
      const num = rx * rx * ry * ry - rx * rx * y1 * y1 - ry * ry * x1 * x1;
      const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / (rx * rx * y1 * y1 + ry * ry * x1 * x1)));
      const cx1 = (coef * rx * y1) / ry; const cy1 = (-coef * ry * x1) / rx;
      const cx = cos * cx1 - sin * cy1 + (x + ex) / 2; const cy = sin * cx1 + cos * cy1 + (y + ey) / 2;
      const angle = (ux, uy, vx, vy) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
      const t1 = angle(1, 0, (x1 - cx1) / rx, (y1 - cy1) / ry);
      let dt = angle((x1 - cx1) / rx, (y1 - cy1) / ry, (-x1 - cx1) / rx, (-y1 - cy1) / ry);
      if (!sweep && dt > 0) dt -= 2 * Math.PI;
      if (sweep && dt < 0) dt += 2 * Math.PI;
      const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
      const step = dt / n;
      const k = (4 / 3) * Math.tan(step / 4);
      const at = (a) => [cx + rx * Math.cos(a) * cos - ry * Math.sin(a) * sin, cy + rx * Math.cos(a) * sin + ry * Math.sin(a) * cos];
      const tangent = (a) => [-rx * Math.sin(a) * cos - ry * Math.cos(a) * sin, -rx * Math.sin(a) * sin + ry * Math.cos(a) * cos];
      for (let s2 = 0; s2 < n; s2 += 1) {
        const a1 = t1 + s2 * step; const a2 = a1 + step;
        const [p1x, p1y] = at(a1); const [p2x, p2y] = s2 === n - 1 ? [ex, ey] : at(a2);
        const [d1x, d1y] = tangent(a1); const [d2x, d2y] = tangent(a2);
        cubic(p1x + k * d1x, p1y + k * d1y, p2x - k * d2x, p2y - k * d2y, p2x, p2y);
      }
    };
    while (i < d.length) {
      skip();
      if (i >= d.length) break;
      if (/[a-zA-Z]/.test(d[i])) { cmd = d[i]; i += 1; }
      const rel = cmd === cmd.toLowerCase();
      const ox = rel ? x : 0; const oy = rel ? y : 0;
      const C = cmd.toUpperCase();
      if (C === 'Z') {
        out.push({ c: 'Z' });
        x = sx; y = sy; lastC = null; lastQ = null;
        continue;
      }
      const before = i;
      if (C === 'M') {
        const a = number(); const b = number();
        if (b == null) break;
        x = ox + a; y = oy + b; sx = x; sy = y;
        out.push({ c: 'M', p: [x, y] });
        cmd = rel ? 'l' : 'L';
        lastC = null; lastQ = null;
        continue;
      }
      if (C === 'L') { const a = number(); const b = number(); if (b == null) break; x = ox + a; y = oy + b; out.push({ c: 'L', p: [x, y] }); }
      else if (C === 'H') { const a = number(); if (a == null) break; x = (rel ? x : 0) + a; out.push({ c: 'L', p: [x, y] }); }
      else if (C === 'V') { const a = number(); if (a == null) break; y = (rel ? y : 0) + a; out.push({ c: 'L', p: [x, y] }); }
      else if (C === 'C') {
        const v = [number(), number(), number(), number(), number(), number()];
        if (v[5] == null) break;
        cubic(ox + v[0], oy + v[1], ox + v[2], oy + v[3], ox + v[4], oy + v[5]);
        lastQ = null;
        continue;
      } else if (C === 'S') {
        const v = [number(), number(), number(), number()];
        if (v[3] == null) break;
        const [rx1, ry1] = lastC ? [2 * x - lastC[0], 2 * y - lastC[1]] : [x, y];
        cubic(rx1, ry1, ox + v[0], oy + v[1], ox + v[2], oy + v[3]);
        lastQ = null;
        continue;
      } else if (C === 'Q') {
        const v = [number(), number(), number(), number()];
        if (v[3] == null) break;
        quad(ox + v[0], oy + v[1], ox + v[2], oy + v[3]);
        lastC = null;
        continue;
      } else if (C === 'T') {
        const v = [number(), number()];
        if (v[1] == null) break;
        const [qx, qy] = lastQ ? [2 * x - lastQ[0], 2 * y - lastQ[1]] : [x, y];
        quad(qx, qy, ox + v[0], oy + v[1]);
        lastC = null;
        continue;
      } else if (C === 'A') {
        const rx = number(); const ry = number(); const phi = number();
        if (phi == null) break;
        const large = flag(); const sweep = flag();
        const ex = number(); const ey = number();
        if (ey == null) break;
        arc(rx, ry, phi, large, sweep, ox + ex, oy + ey);
      } else break;
      lastC = null; lastQ = null;
      if (i === before) break;
    }
    return out;
  };

  const slides = [];
  document.querySelectorAll('.ff-slide').forEach((slide) => {
    const sr = slide.getBoundingClientRect();
    const box = (r) => ({ x: round(r.left - sr.left), y: round(r.top - sr.top), w: round(r.width), h: round(r.height) });
    const shapes = [];
    const texts = [];
    const pt = (x, y) => ({ x: round(x - sr.left), y: round(y - sr.top) });

    // 1. Boxes, borders, rings, gradients, images and SVG drawings, in document order.
    const drawSvg = (svg) => {
      for (const el of svg.querySelectorAll('circle, ellipse, polyline, polygon, path, line, rect')) {
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        const m = el.getScreenCTM();
        if (!m) continue;
        const map = (x, y) => pt(m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f);
        const scale = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c));
        const opacity = Number(cs.opacity) || 1;
        const stroke = color(cs.stroke);
        const fill = color(cs.fill);
        const strokeWidth = round(cs.vectorEffect === 'non-scaling-stroke' ? px(cs.strokeWidth) : px(cs.strokeWidth) * scale);
        const tag = el.tagName.toLowerCase();
        const cap = cs.strokeLinecap;
        const join = cs.strokeLinejoin;
        const name = svg.dataset.icon ? `icon ${svg.dataset.icon}` : undefined;
        if (tag === 'circle') {
          const c = map(el.cx.baseVal.value, el.cy.baseVal.value);
          const r = round(el.r.baseVal.value * scale);
          if (cs.strokeDasharray && cs.strokeDasharray !== 'none' && stroke) {
            const length = el.hasAttribute('pathLength') ? Number(el.getAttribute('pathLength')) : 2 * Math.PI * el.r.baseVal.value;
            const dash = px(cs.strokeDasharray.split(/[ ,]+/)[0]);
            const rotation = (Math.atan2(m.b, m.a) * 180) / Math.PI;
            const start = ((-px(cs.strokeDashoffset) / length) * 360 + rotation + 720) % 360;
            shapes.push({ type: 'arc', cx: c.x, cy: c.y, r, start: round(start), sweep: round((dash / length) * 360), width: strokeWidth, color: stroke, opacity });
          } else {
            shapes.push({ type: 'ellipse', x: round(c.x - r), y: round(c.y - r), w: 2 * r, h: 2 * r, fill, stroke, strokeWidth, opacity, name });
          }
        } else if (tag === 'ellipse') {
          const c = map(el.cx.baseVal.value, el.cy.baseVal.value);
          const rx = round(el.rx.baseVal.value * scale);
          const ry = round(el.ry.baseVal.value * scale);
          shapes.push({ type: 'ellipse', x: round(c.x - rx), y: round(c.y - ry), w: 2 * rx, h: 2 * ry, fill, stroke, strokeWidth, opacity, name });
        } else if (tag === 'rect') {
          const a = map(el.x.baseVal.value, el.y.baseVal.value);
          const w = round(el.width.baseVal.value * scale);
          const h = round(el.height.baseVal.value * scale);
          const r = round(Math.min(el.rx.baseVal.value || el.ry.baseVal.value, el.width.baseVal.value / 2, el.height.baseVal.value / 2) * scale);
          shapes.push({ type: 'box', x: a.x, y: a.y, w, h, radii: [r, r, r, r], fill, stroke, strokeWidth, opacity, name });
        } else if (tag === 'line') {
          const a = map(el.x1.baseVal.value, el.y1.baseVal.value);
          const b = map(el.x2.baseVal.value, el.y2.baseVal.value);
          shapes.push({ type: 'path', segments: [{ c: 'M', p: [a.x, a.y] }, { c: 'L', p: [b.x, b.y] }], stroke, strokeWidth, cap, join, opacity, name });
        } else if (tag === 'polyline' || tag === 'polygon') {
          const segments = [...el.points].map((q, i) => {
            const p = map(q.x, q.y);
            return { c: i ? 'L' : 'M', p: [p.x, p.y] };
          });
          if (tag === 'polygon') segments.push({ c: 'Z' });
          shapes.push({ type: 'path', segments, fill: tag === 'polygon' ? fill : null, stroke, strokeWidth, cap, join, opacity, name });
        } else if (tag === 'path') {
          const segments = pathSegments(el.getAttribute('d')).map((seg) => {
            if (seg.c === 'Z') return seg;
            const p = [];
            for (let i = 0; i < seg.p.length; i += 2) {
              const q = map(seg.p[i], seg.p[i + 1]);
              p.push(q.x, q.y);
            }
            return { c: seg.c, p };
          });
          shapes.push({ type: 'path', segments, fill, stroke, strokeWidth, cap, join, opacity, name });
        }
      }
    };

    for (const el of slide.querySelectorAll('*')) {
      if (el.closest('svg')) {
        if (el.tagName.toLowerCase() === 'svg' && !el.parentElement.closest('svg')) drawSvg(el);
        continue;
      }
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      const b = box(r);
      const radii = [cs.borderTopLeftRadius, cs.borderTopRightRadius, cs.borderBottomRightRadius, cs.borderBottomLeftRadius]
        .map((v) => round(radius(v, b.w, b.h)));
      const ellipse = cs.borderTopLeftRadius === '50%' && radii.every((v) => v === radii[0]);
      const kind = ellipse ? 'ellipse' : 'box';
      const shadow = rings(cs.boxShadow);

      for (const s of shadow.filter((x) => !x.inset)) {
        shapes.push({ type: kind, x: b.x - s.spread, y: b.y - s.spread, w: b.w + 2 * s.spread, h: b.h + 2 * s.spread,
          radii: radii.map((v) => (v ? v + s.spread : 0)), fill: s.color });
      }
      const bg = color(cs.backgroundColor);
      const gradient = /linear-gradient\(90deg,\s*(rgba?\([^)]*\))\s+([\d.]+)%,\s*(rgba?\([^)]*\))/.exec(cs.backgroundImage);
      if (gradient) {
        shapes.push({ type: kind, ...b, radii, fill: color(gradient[3]), part: { fill: color(gradient[1]), fraction: Number(gradient[2]) / 100 } });
      } else if (bg) {
        shapes.push({ type: kind, ...b, radii, fill: bg });
      }
      for (const s of shadow.filter((x) => x.inset)) {
        shapes.push({ type: 'box', x: b.x + s.spread / 2, y: b.y + s.spread / 2, w: b.w - s.spread, h: b.h - s.spread,
          radii: radii.map((v) => Math.max(0, v - s.spread / 2)), stroke: s.color, strokeWidth: s.spread });
      }
      const sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => ({
        side, width: cs[`border${side}Style`] === 'none' ? 0 : px(cs[`border${side}Width`]), color: color(cs[`border${side}Color`]),
      }));
      const drawn = sides.filter((s) => s.width > 0 && s.color);
      if (drawn.length === 4 && drawn.every((s) => s.width === drawn[0].width && s.color.hex === drawn[0].color.hex)) {
        const w = drawn[0].width;
        shapes.push({ type: kind, x: b.x + w / 2, y: b.y + w / 2, w: b.w - w, h: b.h - w,
          radii: radii.map((v) => Math.max(0, v - w / 2)), stroke: drawn[0].color, strokeWidth: w });
      } else {
        for (const s of drawn) {
          const half = s.width / 2;
          const line = {
            Top: [b.x, b.y + half, b.x + b.w, b.y + half],
            Bottom: [b.x, b.y + b.h - half, b.x + b.w, b.y + b.h - half],
            Left: [b.x + half, b.y, b.x + half, b.y + b.h],
            Right: [b.x + b.w - half, b.y, b.x + b.w - half, b.y + b.h],
          }[s.side];
          shapes.push({ type: 'line', x1: round(line[0]), y1: round(line[1]), x2: round(line[2]), y2: round(line[3]), stroke: s.color, strokeWidth: s.width });
        }
      }
      if (el.tagName.toLowerCase() === 'img' && el.currentSrc) shapes.push({ type: 'image', ...b, src: el.currentSrc });
    }

    // 2. Text: one entry per block of text (a paragraph, a label), with its lines as laid out, each made of styled runs.
    const blocks = new Map();
    const containerOf = (el) => {
      let c = el;
      while (c !== slide && getComputedStyle(c).display === 'inline') c = c.parentElement;
      return c;
    };
    const blockFor = (el) => {
      if (!blocks.has(el)) {
        const cs = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        const content = {
          x: r.left - sr.left + px(cs.paddingLeft) + px(cs.borderLeftWidth),
          y: r.top - sr.top + px(cs.paddingTop) + px(cs.borderTopWidth),
          w: r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth),
          h: r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth),
        };
        const fontSize = px(cs.fontSize);
        blocks.set(el, {
          ...Object.fromEntries(Object.entries(content).map(([k, v]) => [k, round(v)])),
          align: cs.textAlign === 'start' ? 'left' : cs.textAlign === 'end' ? 'right' : cs.textAlign,
          lineHeight: round(cs.lineHeight === 'normal' ? fontSize * 1.2 : px(cs.lineHeight)),
          fragments: [],
          role: el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : el.tagName.toLowerCase(),
        });
      }
      return blocks.get(el);
    };

    const range = document.createRange();
    const walker = document.createTreeWalker(slide, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (!parent || parent.closest('svg')) continue;
      const cs = getComputedStyle(parent);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const upper = cs.textTransform === 'uppercase';
      const style = {
        family: family(cs.fontFamily),
        size: round(px(cs.fontSize)),
        weight: Number(cs.fontWeight) || 400,
        italic: cs.fontStyle === 'italic',
        color: color(cs.color),
        letterSpacing: cs.letterSpacing === 'normal' ? 0 : round(px(cs.letterSpacing)),
        numeric: cs.fontVariantNumeric === 'normal' ? '' : cs.fontVariantNumeric,
        variation: cs.fontVariationSettings === 'normal' ? '' : cs.fontVariationSettings,
      };
      const block = blockFor(containerOf(parent));
      const raw = node.textContent;

      // Exact positions, line by line, from the glyph boxes.
      const base = ascent(cs);
      let frag = null;
      for (let i = 0; i < raw.length; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        if (!rect || rect.width === 0) continue;
        const ch = upper ? raw[i].toUpperCase() : raw[i];
        if (frag && Math.abs(rect.top - frag.top) < 1 && rect.left >= frag.right - 1) {
          frag.text += /\s/.test(ch) ? ' ' : ch;
          frag.right = rect.right;
        } else {
          if (frag) block.fragments.push(frag);
          frag = { text: /\s/.test(ch) ? ' ' : ch, left: rect.left, right: rect.right, top: rect.top, height: rect.height, baseline: rect.top + base, ...style };
        }
      }
      if (frag) block.fragments.push(frag);
    }

    for (const block of blocks.values()) {
      // Spaces are kept (a run may end with the space before the next one); only blank runs go.
      const fragments = block.fragments.filter((f) => f.text.trim());
      if (!fragments.length) continue;
      const lines = [];
      for (const f of fragments) {
        const item = { text: f.text, x: round(f.left - sr.left), w: round(f.right - f.left), family: f.family, size: f.size,
          weight: f.weight, italic: f.italic, color: f.color, letterSpacing: f.letterSpacing, numeric: f.numeric, variation: f.variation };
        const baseline = round(f.baseline - sr.top);
        const line = lines.find((l) => Math.abs(l.baseline - baseline) < 1.5);
        // Top of the line box: the glyph box sits in the middle of the line height.
        const top = round(f.top - sr.top - (block.lineHeight - f.height) / 2);
        if (line) {
          line.runs.push(item);
          line.top = Math.min(line.top, top);
        } else lines.push({ baseline, top, runs: [item] });
      }
      lines.sort((a, b) => a.baseline - b.baseline);
      lines.forEach((l) => l.runs.sort((a, b) => a.x - b.x));
      texts.push({ type: 'text', x: block.x, y: block.y, w: block.w, h: block.h, align: block.align, lineHeight: block.lineHeight,
        role: block.role, lines });
    }

    const background = color(getComputedStyle(slide).backgroundColor) ?? { hex: 'FFFFFF', alpha: 1 };
    slides.push({ index: Number(slide.dataset.slide), width: round(sr.width), height: round(sr.height), background, items: [...shapes, ...texts] });
  });
  return slides;
}
