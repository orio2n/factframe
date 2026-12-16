import { didYouMean } from './suggest.js';
import { formatValue } from './text.js';

/** Parse a formula made of fact ids, numbers, + - * / and parentheses. */
export function parseFormula(src) {
  const tokens = String(src).match(/[A-Za-z_][\w.]*|\d+(?:\.\d+)?|[-+*/()]|\S/g) ?? [];
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  const factor = () => {
    const t = next();
    if (t === '(') {
      const node = expr();
      if (next() !== ')') throw new Error('missing closing parenthesis');
      return node;
    }
    if (t === '-') return { op: 'neg', a: factor() };
    if (t && /^\d/.test(t)) return { num: Number(t) };
    if (t && /^[A-Za-z_]/.test(t)) return { id: t };
    throw new Error(`unexpected "${t ?? 'end of formula'}"`);
  };
  const term = () => {
    let node = factor();
    while (peek() === '*' || peek() === '/') node = { op: next(), a: node, b: factor() };
    return node;
  };
  const expr = () => {
    let node = term();
    while (peek() === '+' || peek() === '-') node = { op: next(), a: node, b: term() };
    return node;
  };
  const tree = expr();
  if (i < tokens.length) throw new Error(`unexpected "${tokens[i]}"`);
  return tree;
}

function evaluate(node, lookup) {
  if ('num' in node) return node.num;
  if ('id' in node) return lookup(node.id);
  const a = evaluate(node.a, lookup);
  if (node.op === 'neg') return -a;
  const b = evaluate(node.b, lookup);
  if (node.op === '+') return a + b;
  if (node.op === '-') return a - b;
  if (node.op === '*') return a * b;
  if (b === 0) throw new Error('division by zero');
  return a / b;
}

function sameValue(a, b, decimals) {
  if (decimals != null) return Math.abs(a - b) <= 0.5 * 10 ** -decimals + 1e-9;
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * Resolves every number shown in the infographic to a "fact":
 * { id, value, display, unit, decimals, label, sourceIds, provenance, ok }.
 * A fact read from a table takes its value from the cell; a fact from a document or URL
 * must state its value and say where it is (locator); a derived fact is computed from a formula.
 */
export class FactStore {
  constructor({ spec, registry, issues, locale }) {
    this.defs = spec.facts ?? {};
    this.sources = spec.sources ?? {};
    this.registry = registry;
    this.issues = issues;
    this.locale = locale;
    this.cache = new Map();
    this.resolving = new Set();
    this.used = new Map(); // id -> { fact, slides: Set<number> }
  }

  /** Resolve every declared fact up front so errors point at facts.<id>. */
  resolveDeclared() {
    for (const id of Object.keys(this.defs)) this.resolve(id, { path: `facts.${id}` });
  }

  resolve(ref, where = {}) {
    let id;
    let def;
    if (typeof ref === 'string') {
      id = ref;
      def = this.defs[ref];
      if (!def) {
        this.issues.error('unknown-fact', `Fact "${ref}" is not declared in "facts".`, {
          ...where,
          hint: `${didYouMean(ref, Object.keys(this.defs))}Otherwise declare it in "facts" with its source.`,
        });
        return null;
      }
    } else if (ref && typeof ref === 'object') {
      def = ref;
      id = ref.id ?? (ref.source && ref.cell ? `${ref.source}:${ref.cell}` : `inline:${JSON.stringify(ref)}`);
    } else {
      this.issues.error('invalid-fact', 'Invalid fact reference: expected an id or an object { source, cell }.', where);
      return null;
    }
    if (this.cache.has(id)) return this.cache.get(id);
    if (this.resolving.has(id)) {
      this.issues.error('formula-cycle', `Fact "${id}" depends on itself through a formula.`, { ...where, path: `facts.${id}` });
      return null;
    }
    this.resolving.add(id);
    const fact = def.formula != null ? this.derive(id, def, where) : this.build(id, def, where);
    this.resolving.delete(id);
    this.cache.set(id, fact);
    return fact;
  }

  finish(fact, def) {
    fact.ok = typeof fact.value === 'number' && Number.isFinite(fact.value);
    fact.prefix = def.prefix;
    fact.display = formatValue(fact.value, {
      locale: this.locale, decimals: def.decimals, unit: def.unit, prefix: def.prefix, sign: def.sign,
    });
    return fact;
  }

  /** A fact computed from other facts: { "formula": "a - b", "unit": "points" }. */
  derive(id, def, where) {
    const at = { ...where, path: `facts.${id}` };
    const fact = {
      id, value: null, unit: def.unit, decimals: def.decimals, label: def.label, note: def.note,
      source: null, sourceIds: [], inputs: [], provenance: null, ok: false,
    };
    try {
      const tree = parseFormula(def.formula);
      const inputs = new Map();
      const value = evaluate(tree, (ref) => {
        const input = this.resolve(ref, at);
        if (!input?.ok) throw new Error(`fact "${ref}" is missing or invalid`);
        inputs.set(ref, input);
        return input.value;
      });
      fact.inputs = [...inputs.values()];
      fact.sourceIds = [...new Set(fact.inputs.flatMap((f) => f.sourceIds))];
      const shown = String(def.formula).replace(/[A-Za-z_][\w.]*/g, (ref) => String(inputs.get(ref)?.value ?? ref));
      fact.provenance = `computed: ${def.formula} = ${shown}`;
      fact.value = value * (def.scale ?? 1);
      if (typeof def.value === 'number' && !sameValue(def.value, fact.value, def.decimals)) {
        this.issues.error('value-mismatch', `Fact "${id}" is ${def.value} in the spec but the formula gives ${fact.value}.`, {
          ...at, hint: 'The formula wins: remove "value" or fix the formula.',
        });
      }
    } catch (err) {
      this.issues.error('invalid-formula', `Formula of fact "${id}": ${err.message}.`, {
        ...at, hint: 'Example: "formula": "(sales_2026 - sales_2025) / sales_2025 * 100".',
      });
    }
    return this.finish(fact, def);
  }

  build(id, def, where) {
    const at = { ...where, path: where.path ?? `facts.${id}` };
    const fact = {
      id,
      value: null,
      unit: def.unit,
      decimals: def.decimals,
      label: def.label,
      note: def.note,
      source: def.source,
      sourceIds: def.source ? [def.source] : [],
      provenance: null,
      ok: false,
    };
    const src = def.source ? this.sources[def.source] : undefined;

    if (!def.source) {
      this.issues.error('fact-no-source', `Fact "${id}" has no source.`, {
        ...at,
        hint: 'Add "source": "<id>" pointing to an entry of "sources". A figure without a source cannot be published.',
      });
    } else if (!src) {
      this.issues.error('unknown-source', `Fact "${id}" cites source "${def.source}", which is not in "sources".`, {
        ...at, hint: `${didYouMean(def.source, Object.keys(this.sources))}Sources: ${Object.keys(this.sources).join(', ') || 'none declared'}.`,
      });
    } else if (src.file || src.data != null) {
      if (!def.cell) {
        this.issues.error('fact-no-cell', `Fact "${id}" comes from a table (${src.file ?? 'embedded data'}) but gives no cell.`, {
          ...at,
          hint: 'Add "cell": "B3" (or "Sheet1!B3" for an Excel workbook).',
        });
      } else {
        const cell = this.registry.cell(def.source, def.cell);
        if (cell.error) {
          this.issues.error('source-cell', `Fact "${id}": ${cell.error}`, at);
        } else if (cell.value == null) {
          this.issues.error('not-a-number', `Fact "${id}": cell ${cell.address} contains "${cell.raw}", not a number.`, at);
        } else {
          const value = cell.value * (def.scale ?? 1);
          fact.provenance = cell.address;
          fact.raw = cell.raw;
          if (typeof def.value === 'number' && !sameValue(def.value, value, def.decimals)) {
            this.issues.error('value-mismatch', `Fact "${id}" is ${def.value} in the spec but ${value} in ${cell.address}.`, {
              ...at,
              hint: 'The cell wins: remove "value" or fix the source.',
            });
          }
          fact.value = value;
        }
      }
    } else {
      if (typeof def.value !== 'number') {
        this.issues.error('fact-no-value', `Fact "${id}" has no numeric "value".`, at);
      } else {
        fact.value = def.value;
      }
      fact.provenance = def.locator ?? null;
      if (!def.locator) {
        this.issues.warn('fact-no-locator', `Fact "${id}" does not say where to find it in "${src.title ?? def.source}".`, {
          ...at,
          hint: 'Add "locator": "p. 12, table 3" (or a chart, a paragraph, an exact quote).',
        });
      }
    }
    return this.finish(fact, def);
  }

  /** Labels given as a list, or read from a range of a table source. Returns null once an error is reported. */
  labels(source, labels, where, what = 'Labels') {
    if (Array.isArray(labels)) return labels.map(String);
    const found = this.registry.range(source, labels);
    if (found.error) {
      this.issues.error('invalid-series', `${what}: ${found.error}`, where);
      return null;
    }
    return found.refs.map((r) => {
      const c = this.registry.cell(source, r);
      return c.error ? '' : c.raw;
    });
  }

  /** A series read from cell ranges: { source, labels: "A2:A6" | [..], values: "B2:B6", unit, ... } */
  series(def, where) {
    if (!def || typeof def !== 'object' || !def.source || !def.values) {
      this.issues.error('invalid-series', 'A "series" needs { "source", "labels", "values" }.', where);
      return [];
    }
    const values = this.registry.range(def.source, def.values);
    if (values.error) {
      this.issues.error('invalid-series', `Values of the series: ${values.error}`, where);
      return [];
    }
    const valueRefs = values.refs;
    const labels = def.labels ? this.labels(def.source, def.labels, where, 'Labels of the series') : valueRefs.map(() => '');
    if (!labels) return [];
    if (labels.length !== valueRefs.length) {
      this.issues.error('invalid-series', `The series has ${labels.length} labels for ${valueRefs.length} values.`, where);
      return [];
    }
    return valueRefs.map((ref, i) => ({
      label: labels[i],
      fact: this.resolve({
        id: `${def.source}:${ref}`,
        source: def.source,
        cell: ref,
        unit: def.unit,
        decimals: def.decimals,
        scale: def.scale,
        prefix: def.prefix,
        sign: def.sign,
      }, where),
    }));
  }

  /** Record that a fact is shown on a slide, or only used there to compute what is shown (shown: false). */
  markUsed(fact, slide, shown = true) {
    const entry = this.used.get(fact.id) ?? { fact, slides: new Set(), inputSlides: new Set() };
    (shown ? entry.slides : entry.inputSlides).add(slide);
    this.used.set(fact.id, entry);
  }
}
