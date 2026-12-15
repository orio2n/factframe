const NNBSP = ' '; // narrow no-break space (French typography before % and symbols)
const NBSP = ' ';

export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Format a number for display, following the locale's typography. */
export function formatValue(value, { locale = 'en-US', decimals, unit, prefix, sign } = {}) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '??';
  const opts = {};
  if (decimals != null) {
    opts.minimumFractionDigits = decimals;
    opts.maximumFractionDigits = decimals;
  } else {
    opts.maximumFractionDigits = Number.isInteger(value) ? 0 : 1;
  }
  if (sign) opts.signDisplay = 'exceptZero';
  let out = new Intl.NumberFormat(locale, opts).format(value);
  if (prefix) out = prefix + out;
  if (unit) {
    const french = locale.toLowerCase().startsWith('fr');
    const word = /^\p{L}/u.test(unit) && !/^(k|M|Md)?€$/.test(unit);
    // "3,2 jours" takes a regular no-break space; symbols take a narrow one in French ("54 %", "12 €").
    const glue = word ? NBSP : french ? NNBSP : unit === '%' ? '' : NBSP;
    out += glue + unit;
  }
  return out;
}

/** Round the way the display does, so sums can be checked on what the reader sees. */
export function roundForDisplay(value, decimals) {
  const d = decimals ?? (Number.isInteger(value) ? 0 : 1);
  const f = 10 ** d;
  return Math.round(value * f) / f;
}

// Units in English and French, so hand-typed figures are caught in both languages.
const UNIT = String.raw`%|‰|€|\$|£|k€|M€|Md€|Mds?|bn|millions?|billions?|milliards?|pts?|points?|times|fois`;
const NUMBER_RE = new RegExp(
  String.raw`[-+]?\d+(?:[   ]\d{3})*(?:[.,]\d+)?(?:[   ]?(${UNIT}))?(?![\p{L}\d])`,
  'giu',
);

/**
 * Find numbers typed by hand in a text, i.e. not coming from a {{fact}}.
 * Years (2026) and small bare counts ("3 tips", "step 2") are not statistics and are ignored.
 */
export function findHardNumbers(text) {
  const stripped = String(text ?? '').replace(/\{\{[^}]*\}\}/g, ' ');
  const found = [];
  for (const match of stripped.matchAll(NUMBER_RE)) {
    const token = match[0].trim();
    const unit = match[1];
    if (!unit && /^(1[89]|20)\d{2}$/.test(token)) continue;
    if (!unit && /^\d{1,2}$/.test(token)) continue;
    found.push(token);
  }
  return found;
}
