import { expandRange } from './sources.js';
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
      if (next() !== ')') throw new Error('parenthèse fermante manquante');
      return node;
    }
    if (t === '-') return { op: 'neg', a: factor() };
    if (t && /^\d/.test(t)) return { num: Number(t) };
    if (t && /^[A-Za-z_]/.test(t)) return { id: t };
    throw new Error(`élément inattendu « ${t ?? 'fin de formule'} »`);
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
  if (i < tokens.length) throw new Error(`élément inattendu « ${tokens[i]} »`);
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
  if (b === 0) throw new Error('division par zéro');
  return a / b;
}

function sameValue(a, b, decimals) {
  if (decimals != null) return Math.abs(a - b) <= 0.5 * 10 ** -decimals + 1e-9;
  return Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
}

/**
 * Resolves every number shown in the infographic to a "fact":
 * { id, value, display, unit, decimals, label, source, provenance, ok }.
 * A fact read from a file takes its value from the cell; a fact from a document or URL
 * must state its value and say where it is (locator).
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
        this.issues.error('unknown-fact', `Le chiffre « ${ref} » n'est pas déclaré dans "facts".`, {
          ...where,
          hint: 'Déclare-le dans "facts" avec sa source, ou corrige l\'identifiant.',
        });
        return null;
      }
    } else if (ref && typeof ref === 'object') {
      def = ref;
      id = ref.id ?? (ref.source && ref.cell ? `${ref.source}:${ref.cell}` : `inline:${JSON.stringify(ref)}`);
    } else {
      this.issues.error('invalid-fact', 'Référence de chiffre invalide : attendu un identifiant ou un objet { source, cell }.', where);
      return null;
    }
    if (this.cache.has(id)) return this.cache.get(id);
    if (this.resolving.has(id)) {
      this.issues.error('formula-cycle', `Le chiffre « ${id} » dépend de lui-même dans une formule.`, { ...where, path: `facts.${id}` });
      return null;
    }
    this.resolving.add(id);
    const fact = def.formula != null ? this.derive(id, def, where) : this.build(id, def, where);
    this.resolving.delete(id);
    this.cache.set(id, fact);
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
        if (!input?.ok) throw new Error(`le chiffre « ${ref} » est introuvable ou invalide`);
        inputs.set(ref, input);
        return input.value;
      });
      fact.inputs = [...inputs.values()];
      fact.sourceIds = [...new Set(fact.inputs.flatMap((f) => f.sourceIds))];
      const shown = String(def.formula).replace(/[A-Za-z_][\w.]*/g, (ref) => String(inputs.get(ref)?.value ?? ref));
      fact.provenance = `calcul : ${def.formula} = ${shown}`;
      fact.value = value * (def.scale ?? 1);
      if (typeof def.value === 'number' && !sameValue(def.value, fact.value, def.decimals)) {
        this.issues.error('value-mismatch', `Le chiffre « ${id} » vaut ${def.value} dans la spec mais le calcul donne ${fact.value}.`, {
          ...at, hint: 'Le calcul fait foi : retire "value" ou corrige la formule.',
        });
      }
    } catch (err) {
      this.issues.error('invalid-formula', `Formule du chiffre « ${id} » : ${err.message}.`, {
        ...at, hint: 'Exemple : "formula": "(ventes_2026 - ventes_2025) / ventes_2025 * 100".',
      });
    }
    fact.ok = typeof fact.value === 'number' && Number.isFinite(fact.value);
    fact.display = formatValue(fact.value, {
      locale: this.locale, decimals: def.decimals, unit: def.unit, prefix: def.prefix, sign: def.sign,
    });
    return fact;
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
      this.issues.error('fact-no-source', `Le chiffre « ${id} » n'a pas de source.`, {
        ...at,
        hint: 'Ajoute "source": "<id>" qui pointe vers une entrée de "sources". Un chiffre sans source ne peut pas être publié.',
      });
    } else if (!src) {
      this.issues.error('unknown-source', `Le chiffre « ${id} » cite la source « ${def.source} », qui n'existe pas dans "sources".`, at);
    } else if (src.file || src.data != null) {
      if (!def.cell) {
        this.issues.error('fact-no-cell', `Le chiffre « ${id} » vient d'un tableau (${src.file ?? 'données intégrées'}) mais n'indique pas sa cellule.`, {
          ...at,
          hint: 'Ajoute "cell": "B3" (ou "Feuil1!B3" pour un classeur Excel).',
        });
      } else {
        const cell = this.registry.cell(def.source, def.cell);
        if (cell.error) {
          this.issues.error('source-cell', `Chiffre « ${id} » : ${cell.error}`, at);
        } else if (cell.value == null) {
          this.issues.error('not-a-number', `Chiffre « ${id} » : la cellule ${cell.address} contient « ${cell.raw} », pas un nombre.`, at);
        } else {
          const value = cell.value * (def.scale ?? 1);
          fact.provenance = cell.address;
          fact.raw = cell.raw;
          if (typeof def.value === 'number' && !sameValue(def.value, value, def.decimals)) {
            this.issues.error('value-mismatch', `Le chiffre « ${id} » vaut ${def.value} dans la spec mais ${value} dans ${cell.address}.`, {
              ...at,
              hint: 'La cellule fait foi : retire "value" ou corrige la source.',
            });
          }
          fact.value = value;
        }
      }
    } else {
      if (typeof def.value !== 'number') {
        this.issues.error('fact-no-value', `Le chiffre « ${id} » n'a pas de "value" numérique.`, at);
      } else {
        fact.value = def.value;
      }
      fact.provenance = def.locator ?? null;
      if (!def.locator) {
        this.issues.warn('fact-no-locator', `Le chiffre « ${id} » ne dit pas où le trouver dans « ${src.title ?? def.source} ».`, {
          ...at,
          hint: 'Ajoute "locator": "p. 12, tableau 3" (ou graphique, paragraphe, citation exacte).',
        });
      }
    }

    fact.ok = typeof fact.value === 'number' && Number.isFinite(fact.value);
    fact.display = formatValue(fact.value, {
      locale: this.locale, decimals: def.decimals, unit: def.unit, prefix: def.prefix, sign: def.sign,
    });
    return fact;
  }

  /** A series read from cell ranges: { source, labels: "A2:A6" | [..], values: "B2:B6", unit, ... } */
  series(def, where) {
    if (!def || typeof def !== 'object' || !def.source || !def.values) {
      this.issues.error('invalid-series', 'Une "series" attend { "source", "labels", "values" }.', where);
      return [];
    }
    const valueRefs = expandRange(def.values);
    if (!valueRefs) {
      this.issues.error('invalid-series', `Plage de valeurs invalide « ${def.values} » (attendu par ex. B2:B6).`, where);
      return [];
    }
    let labels;
    if (Array.isArray(def.labels)) {
      labels = def.labels.map(String);
    } else if (def.labels) {
      const refs = expandRange(def.labels);
      if (!refs) {
        this.issues.error('invalid-series', `Plage de libellés invalide « ${def.labels} ».`, where);
        return [];
      }
      labels = refs.map((r) => {
        const c = this.registry.cell(def.source, r);
        return c.error ? '' : c.raw;
      });
    } else {
      labels = valueRefs.map(() => '');
    }
    if (labels.length !== valueRefs.length) {
      this.issues.error('invalid-series', `La série a ${labels.length} libellés pour ${valueRefs.length} valeurs.`, where);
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

  markUsed(fact, slide) {
    const entry = this.used.get(fact.id) ?? { fact, slides: new Set() };
    entry.slides.add(slide);
    this.used.set(fact.id, entry);
  }
}
