// PowerPoint export: one deck, drawn from the scene read in the browser, with native shapes and
// real text boxes, so every title, label and figure can be edited in PowerPoint, Keynote or Google Slides.
import JSZip from 'jszip';
import PptxGenJS from 'pptxgenjs';

const DPI = 96;
// Shapes whose name starts with this get round line ends and joins (pptxgenjs cannot set them).
const ROUND = '\u2060round';
const inch = (v) => Math.round((v / DPI) * 10000) / 10000;
const pt = (v) => Math.round(v * 0.75 * 100) / 100;

const fill = (c) => (c ? { color: c.hex, ...(c.alpha < 1 ? { transparency: Math.round((1 - c.alpha) * 100) } : {}) } : undefined);
const line = (c, width) => (c && width ? { color: c.hex, width: pt(width), ...(c.alpha < 1 ? { transparency: Math.round((1 - c.alpha) * 100) } : {}) } : undefined);
const withOpacity = (c, opacity = 1) => (c ? { ...c, alpha: c.alpha * opacity } : c);

/** Custom geometry for a box whose corners have different radii (tl, tr, br, bl), in inches from its top-left. */
function roundedPoints(w, h, [tl, tr, br, bl]) {
  const arc = (r, stAng) => ({ x: 0, y: 0, curve: { type: 'arc', wR: r, hR: r, stAng, swAng: 90 } });
  return [
    { x: tl, y: 0, moveTo: true },
    { x: w - tr, y: 0 }, ...(tr ? [arc(tr, 270)] : []),
    { x: w, y: h - br }, ...(br ? [arc(br, 0)] : []),
    { x: bl, y: h }, ...(bl ? [arc(bl, 90)] : []),
    { x: 0, y: tl }, ...(tl ? [arc(tl, 180)] : []),
    { close: true },
  ];
}

function drawBox(slide, item) {
  const x = inch(item.x);
  const y = inch(item.y);
  const w = Math.max(inch(item.w), 0.001);
  const h = Math.max(inch(item.h), 0.001);
  const opts = {
    x, y, w, h, fill: fill(withOpacity(item.fill, item.opacity)), line: line(item.stroke, item.strokeWidth) ?? { type: 'none' },
    ...(item.name ? { objectName: item.name } : {}),
  };
  const radii = (item.radii ?? [0, 0, 0, 0]).map(inch);

  if (item.type === 'ellipse') {
    if (item.part) {
      // A dot filled from the left up to a fraction: the track, then a chord for the filled part.
      slide.addShape('ellipse', { ...opts, fill: fill(item.fill) });
      const f = item.part.fraction;
      if (f >= 0.999) slide.addShape('ellipse', { ...opts, fill: fill(item.part.fill) });
      else if (f > 0.001) {
        const a = (Math.acos(Math.max(-1, Math.min(1, (f - 0.5) * 2))) * 180) / Math.PI;
        slide.addShape('chord', { ...opts, fill: fill(item.part.fill), angleRange: [a, 360 - a] });
      }
      return;
    }
    slide.addShape('ellipse', opts);
    return;
  }
  if (item.part) {
    slide.addShape('rect', { ...opts, fill: fill(item.fill) });
    slide.addShape('rect', { ...opts, w: Math.max(w * item.part.fraction, 0.001), fill: fill(item.part.fill) });
    return;
  }
  if (radii.every((r) => r === 0)) slide.addShape('rect', opts);
  else if (radii.every((r) => r === radii[0])) slide.addShape('roundRect', { ...opts, rectRadius: radii[0] });
  else slide.addShape('custGeom', { ...opts, points: roundedPoints(w, h, radii) });
}

function drawPath(slide, item) {
  const coords = item.segments.flatMap((s) => s.p ?? []);
  if (!coords.length) return;
  const xs = coords.filter((_, i) => i % 2 === 0);
  const ys = coords.filter((_, i) => i % 2 === 1);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const w = Math.max(inch(Math.max(...xs) - x0), 0.001);
  const h = Math.max(inch(Math.max(...ys) - y0), 0.001);
  const X = (v) => inch(v - x0);
  const Y = (v) => inch(v - y0);
  const points = item.segments.map((s) => {
    if (s.c === 'Z') return { close: true };
    if (s.c === 'M') return { x: X(s.p[0]), y: Y(s.p[1]), moveTo: true };
    if (s.c === 'L') return { x: X(s.p[0]), y: Y(s.p[1]) };
    return { x: X(s.p[4]), y: Y(s.p[5]), curve: { type: 'cubic', x1: X(s.p[0]), y1: Y(s.p[1]), x2: X(s.p[2]), y2: Y(s.p[3]) } };
  });
  slide.addShape('custGeom', {
    x: inch(x0), y: inch(y0), w, h, points,
    ...(item.name ? { objectName: item.name } : {}),
    ...(item.cap === 'round' ? { objectName: `${ROUND} ${item.name ?? 'line'}` } : {}),
    fill: fill(withOpacity(item.fill, item.opacity)),
    line: line(withOpacity(item.stroke, item.opacity), item.strokeWidth) ?? { type: 'none' },
  });
}

function drawArc(slide, item) {
  // A donut segment: a block arc between the outer and inner radius, clockwise from 3 o'clock.
  const outer = item.r + item.width / 2;
  if (item.sweep <= 0) return;
  const start = ((item.start % 360) + 360) % 360;
  const end = item.sweep >= 359.99 ? (start + 359.99) % 360 : (start + item.sweep) % 360;
  slide.addShape('blockArc', {
    x: inch(item.cx - outer), y: inch(item.cy - outer), w: inch(2 * outer), h: inch(2 * outer),
    fill: fill(withOpacity(item.color, item.opacity)), line: { type: 'none' },
    angleRange: [Math.round(start * 100) / 100, Math.round(end * 100) / 100],
    arcThicknessRatio: Math.min(1, item.width / outer),
  });
}

function drawLine(slide, item) {
  const x = Math.min(item.x1, item.x2);
  const y = Math.min(item.y1, item.y2);
  slide.addShape('line', {
    x: inch(x), y: inch(y), w: inch(Math.abs(item.x2 - item.x1)), h: inch(Math.abs(item.y2 - item.y1)),
    line: line(item.stroke, item.strokeWidth),
    flipV: (item.x2 - item.x1) * (item.y2 - item.y1) < 0,
  });
}

const runOptions = (r) => ({
  fontFace: r.family,
  fontSize: pt(r.size),
  bold: r.weight >= 600,
  italic: r.italic,
  color: r.color?.hex,
  ...(r.color && r.color.alpha < 1 ? { transparency: Math.round((1 - r.color.alpha) * 100) } : {}),
  ...(r.letterSpacing ? { charSpacing: pt(r.letterSpacing) } : {}),
});

/**
 * One text box per paragraph or label. Lines break where they broke in the browser (soft line breaks
 * inside one paragraph), so titles keep their balanced lines; remove the breaks to let PowerPoint rewrap.
 */
function drawText(slide, item) {
  const runs = [];
  item.lines.forEach((line, i) => {
    line.runs.forEach((r, k) => {
      const prev = line.runs[k - 1];
      // A space the layout shows between two runs, but neither run carries.
      const gap = prev && r.x - (prev.x + prev.w) > r.size * 0.12 && !/\s$/.test(prev.text) && !/^\s/.test(r.text);
      const last = k === line.runs.length - 1;
      let text = (gap ? ' ' : '') + (k === 0 ? r.text.replace(/^\s+/, '') : r.text);
      if (last) text = text.replace(/\s+$/, '');
      runs.push({
        text,
        options: { ...runOptions(r), ...(i > 0 && k === 0 ? { softBreakBefore: true } : {}) },
      });
    });
  });
  if (!runs.length) return;
  // PowerPoint measures text with its own engine: leave some room so a line never wraps earlier than in the PNG.
  const right = Math.max(...item.lines.flatMap((l) => l.runs.map((r) => r.x + r.w)));
  const left = Math.min(...item.lines.flatMap((l) => l.runs.map((r) => r.x)));
  // Start where the glyphs start (text centred by a flex box, e.g. a step number, keeps its place).
  let { x, w } = item;
  if (item.align === 'left' || item.align === 'justify') {
    w = Math.max(x + w, right) - left;
    x = left;
  } else {
    if (right > x + w) w = right - x;
    if (left < x) {
      w += x - left;
      x = left;
    }
  }
  const extra = w * 0.06 + 4;
  if (item.align === 'center') x -= extra / 2;
  else if (item.align === 'right') x -= extra;
  w += extra;
  slide.addText(runs, {
    x: inch(x), y: inch(item.lines[0]?.top ?? item.y), w: inch(w), h: inch(item.lineHeight * item.lines.length),
    margin: 0, align: ['left', 'center', 'right', 'justify'].includes(item.align) ? item.align : 'left', valign: 'top',
    lineSpacing: pt(item.lineHeight), paraSpaceBefore: 0, paraSpaceAfter: 0,
    // A one-line label never wraps ("36%" must not lose its "%"); paragraphs keep wrapping for editing.
    fit: 'none', wrap: item.lines.length > 1, isTextBox: true,
    objectName: String(item.role).replace(/^ff-/, '').replace(/-/g, ' '),
  });
}

/** The whole deck as a Buffer. Slides keep the infographic's size (e.g. 11.25 × 14.06 in for 1080 × 1350 px). */
export async function scenesToPptx(slides, { title = '' } = {}) {
  const pptx = new PptxGenJS();
  const { width, height } = slides[0];
  pptx.defineLayout({ name: 'factframe', width: inch(width), height: inch(height) });
  pptx.layout = 'factframe';
  pptx.title = title;
  pptx.company = 'factframe';
  for (const scene of slides) {
    const slide = pptx.addSlide();
    slide.background = { color: scene.background.hex };
    for (const item of scene.items) {
      if (item.type === 'box' || item.type === 'ellipse') drawBox(slide, item);
      else if (item.type === 'path') drawPath(slide, item);
      else if (item.type === 'arc') drawArc(slide, item);
      else if (item.type === 'line') drawLine(slide, item);
      else if (item.type === 'image') slide.addImage({ data: item.src.replace(/^data:/, ''), x: inch(item.x), y: inch(item.y), w: inch(item.w), h: inch(item.h) });
      else if (item.type === 'text') drawText(slide, item);
    }
  }
  return polishSlides(await pptx.write({ outputType: 'nodebuffer' }));
}

/**
 * Two fixes pptxgenjs cannot do itself:
 * - it writes the paragraph properties (<a:pPr>) again before every run; the format only allows them first,
 *   and PowerPoint may offer to "repair" such a file. Keep the first one of each paragraph;
 * - round line ends and joins (icons, chart lines) for the shapes named with ROUND.
 */
async function polishSlides(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  for (const name of Object.keys(zip.files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n))) {
    const xml = await zip.file(name).async('string');
    const fixed = xml.replace(/<a:p>([\s\S]*?)<\/a:p>/g, (paragraph, body) => {
      let seen = false;
      const cleaned = body.replace(/<a:pPr\b[^>]*?(?:\/>|>[\s\S]*?<\/a:pPr>)/g, (pPr) => {
        if (seen) return '';
        seen = true;
        return pPr;
      });
      return `<a:p>${cleaned}</a:p>`;
    }).replace(/<p:sp>(?:(?!<\/p:sp>)[\s\S])*?<\/p:sp>/g, (shape) => {
      if (!shape.includes(`name="${ROUND} `)) return shape;
      return shape.replace(`name="${ROUND} `, 'name="').replace(/<a:ln w="(\d+)">([\s\S]*?)<\/a:ln>/, '<a:ln w="$1" cap="rnd">$2<a:round/></a:ln>');
    });
    zip.file(name, fixed);
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
