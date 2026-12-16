// JSON Schema of a factframe spec, generated from the block catalogue, the formats, the typography presets
// and the icons, so editors (VS Code and others) can autocomplete and check a spec while it is typed.
// `npm run schema` writes it to schema/spec.schema.json; the linter remains the reference.
import { BLOCKS, COMMON_PROPS } from './blocks/index.js';
import { SLIDE_KEYS, SPEC_KEYS, TONES, VALIGNS } from './compile.js';
import { FORMATS } from './formats.js';
import { iconNames } from './icons.js';
import { FONT_FAMILIES, ROLES, TUNING, TYPOGRAPHY } from './typography.js';

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });

const DEFS = {
  factRef: {
    description: 'A fact id declared in "facts", or an inline fact { source, cell }.',
    anyOf: [{ type: 'string' }, { $ref: '#/definitions/fact' }],
  },
  fact: {
    type: 'object',
    description: 'A figure and where it comes from: a table cell ("cell"), a located value ("value" + "locator"), or a formula.',
    properties: {
      source: str('Id of the source in "sources".'),
      cell: str('Cell of a table source: "B3", "Sheet1!B3", or a name defined in the workbook.'),
      value: { type: 'number', description: 'The value, for a URL or document source (with "locator"). For a table source, leave it out: the cell is read.' },
      locator: str('Where the value is in the source: "p. 12, table 3".'),
      formula: str('Formula with fact ids, numbers, + - * / and parentheses: "(sales_2026 - sales_2025) / sales_2025 * 100".'),
      unit: str('Unit shown after the value: "%", "€", "points", "days"…', { examples: ['%', '€', '$', 'M€', 'points', 'days'] }),
      decimals: { type: 'integer', minimum: 0, maximum: 6, description: 'Decimals shown.' },
      scale: { type: 'number', description: 'Multiplier applied to the cell value, e.g. 100 when Excel stores 54% as 0.54.' },
      prefix: str('Text shown before the value, e.g. "$".'),
      sign: { type: 'boolean', description: 'Show + for positive values.' },
      label: str('Default label of the figure.'),
      note: str('Note kept in the source notes.'),
      id: str('Id of an inline fact.'),
    },
    additionalProperties: false,
  },
  series: {
    type: 'object',
    description: 'A series read from cell ranges of a table source.',
    required: ['source', 'values'],
    properties: {
      source: str('Id of the source in "sources".'),
      labels: { description: 'Range of the labels ("A2:A6", or a name defined in the workbook), or a list of labels.', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
      values: str('Range of the values: "B2:B6", or a name defined in the workbook.'),
      unit: str('Unit of the values.'),
      decimals: { type: 'integer', minimum: 0, maximum: 6 },
      scale: { type: 'number' },
      prefix: { type: 'string' },
      sign: { type: 'boolean' },
    },
    additionalProperties: false,
  },
  previousSeries: {
    type: 'object',
    description: 'Values of the previous period, read from cell ranges. Source, labels and display default to those of "series".',
    required: ['values'],
    properties: {
      source: str('Id of the source in "sources" (default: the source of "series").'),
      labels: { description: 'Range of the labels, or a list (default: the labels of "series").', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
      values: str('Range of the values: "C2:C11", or a name defined in the workbook.'),
      unit: str('Unit of the values.'),
      decimals: { type: 'integer', minimum: 0, maximum: 6 },
      scale: { type: 'number' },
      prefix: { type: 'string' },
      sign: { type: 'boolean' },
    },
    additionalProperties: false,
  },
  icon: {
    description: 'A Lucide icon name; find names with "factframe icons <words>".',
    anyOf: [{ enum: iconNames() }, { type: 'string' }],
  },
  chartItems: {
    type: 'array',
    items: { type: 'object', required: ['fact'], properties: { label: { type: 'string' }, fact: { $ref: '#/definitions/factRef' } }, additionalProperties: false },
  },
};

// The shape of the items of list-like props, by block and prop.
const ITEMS = {
  'stat-grid.items': { type: 'object', required: ['fact'], properties: { fact: { $ref: '#/definitions/factRef' }, label: { type: 'string' }, icon: { $ref: '#/definitions/icon' } }, additionalProperties: false },
  'steps.items': { type: 'object', required: ['title'], properties: { title: { type: 'string' }, text: { type: 'string' }, icon: { $ref: '#/definitions/icon' } }, additionalProperties: false },
  'timeline.items': { type: 'object', required: ['date', 'title'], properties: { date: { type: 'string' }, title: { type: 'string' }, text: { type: 'string' } }, additionalProperties: false },
  'text.items': { anyOf: [{ type: 'string' }, { type: 'object', required: ['text'], properties: { text: { type: 'string' }, icon: { $ref: '#/definitions/icon' } }, additionalProperties: false }] },
  'table.columns': {
    type: 'object',
    required: ['label'],
    properties: {
      label: str('Heading of the column ("2026").'),
      values: str('Range of the values, one per row: "B2:B7", or a name defined in the workbook.'),
      facts: { type: 'array', description: 'One fact per row instead of a range; null for a cell without data.', items: { anyOf: [{ $ref: '#/definitions/factRef' }, { type: 'null' }] } },
      source: str('Id of the source of this column (default: the table\'s "source").'),
      unit: str('Unit of the values.'),
      decimals: { type: 'integer', minimum: 0, maximum: 6 },
      scale: { type: 'number' },
      prefix: { type: 'string' },
      sign: { type: 'boolean' },
    },
    additionalProperties: false,
  },
  'line-chart.lines': {
    type: 'object',
    required: ['name'],
    properties: { name: { type: 'string' }, series: { $ref: '#/definitions/series' }, items: { $ref: '#/definitions/chartItems' } },
    additionalProperties: false,
  },
};
const OBJECTS = {
  side: { type: 'object', properties: { title: { type: 'string' }, fact: { $ref: '#/definitions/factRef' }, text: { type: 'string' }, icon: { $ref: '#/definitions/icon' } }, additionalProperties: false },
  'donut.center': { type: 'object', required: ['fact'], properties: { fact: { $ref: '#/definitions/factRef' }, label: { type: 'string' } }, additionalProperties: false },
};

function propSchema(block, name, prop) {
  const description = prop.desc;
  const with$ = (schema) => (description ? { ...schema, description } : schema);
  switch (prop.type) {
    case 'text': return with$({ type: 'string' });
    case 'number': return with$({ type: 'number' });
    case 'boolean': return with$({ type: 'boolean' });
    case 'enum': return with$({ enum: prop.values });
    case 'fact': return with$({ $ref: '#/definitions/factRef' });
    case 'series': return with$({ $ref: name === 'previous' ? '#/definitions/previousSeries' : '#/definitions/series' });
    case 'source': return with$({ type: 'string' });
    case 'icon': return with$({ $ref: '#/definitions/icon' });
    case 'labels': return with$({ anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] });
    case 'object': {
      const known = OBJECTS[`${block}.${name}`] ?? (block === 'comparison' ? OBJECTS.side : null);
      return with$(known ?? { type: 'object' });
    }
    case 'array': {
      if (name === 'items' && ['bar-chart', 'donut', 'line-chart', 'ranking'].includes(block)) return with$({ $ref: '#/definitions/chartItems' });
      const items = ITEMS[`${block}.${name}`];
      return with$({ type: 'array', ...(items ? { items } : {}) });
    }
    default: return with$({});
  }
}

function blockSchemas() {
  return Object.values(BLOCKS).map((block) => ({
    if: { properties: { type: { const: block.type } }, required: ['type'] },
    then: {
      description: block.description,
      required: Object.entries(block.props).filter(([, p]) => p.required).map(([n]) => n),
      properties: {
        type: { const: block.type },
        ...Object.fromEntries(Object.entries(block.props).map(([n, p]) => [n, propSchema(block.type, n, p)])),
        align: { enum: ['left', 'center'], description: 'Text alignment of the block (center for a cover, for example).' },
        comment: { type: 'string', description: 'A note for the authors; not shown.' },
      },
      additionalProperties: false,
    },
  }));
}

export function specSchema() {
  const typographyObject = {
    type: 'object',
    description: 'A preset adjusted with roles (fonts) and tuning values.',
    properties: {
      preset: { enum: Object.keys(TYPOGRAPHY) },
      ...Object.fromEntries(ROLES.map((r) => [r, { description: `Font of the ${r} role.`, anyOf: [{ enum: Object.keys(FONT_FAMILIES) }, { type: 'string' }] }])),
      ...Object.fromEntries(TUNING.map((t) => [t, { type: ['number', 'string'] }])),
    },
    additionalProperties: false,
  };
  const schema = {
    $schema: 'http://json-schema.org/draft-07/schema#',
    $id: 'https://github.com/orio2n/factframe/schema/spec.schema.json',
    title: 'factframe spec',
    description: 'An infographic: its sources, its figures (facts) and its slides. Every figure shown must come from a fact, and every fact from a source.',
    type: 'object',
    required: ['slides'],
    properties: {
      $schema: { type: 'string' },
      title: str('Title of the infographic; names the exported files.'),
      description: str('What the infographic is about; not shown.'),
      comment: str('A note for the authors; not shown.'),
      format: { enum: Object.keys(FORMATS), description: Object.entries(FORMATS).map(([k, f]) => `${k}: ${f.label}`).join('\n') },
      locale: str('Number formatting: "en-US" writes 1,200 and 54%; "fr-FR" writes 1 200 and 54 %.', { examples: ['en-US', 'en-GB', 'fr-FR', 'de-DE', 'es-ES'] }),
      brand: { description: 'A brand kit: "default", the path of a brand JSON file, or an object.', anyOf: [{ type: 'string' }, { type: 'object' }] },
      typography: {
        description: Object.entries(TYPOGRAPHY).map(([k, t]) => `${k}: ${t.heading} / ${t.body} — ${t.usage}`).join('\n'),
        anyOf: [{ enum: Object.keys(TYPOGRAPHY) }, typographyObject],
      },
      tone: { enum: TONES, description: 'Default tone of the slides.' },
      footer: {
        type: 'object',
        properties: { left: str('Text at the left of every footer: author, company.'), pageNumbers: { type: 'boolean', default: true, description: 'Page numbers in the footer.' } },
        additionalProperties: false,
      },
      sources: {
        type: 'object',
        description: 'Where the figures come from, by id.',
        additionalProperties: {
          type: 'object',
          properties: {
            title: str('Exact title of the source, for the reader.'),
            short: str('Short name shown in the slide footer.'),
            publisher: str('Who published it.'),
            date: str('Publication date.'),
            url: str('Link to the publication.'),
            document: str('An offline source: "Acme annual report 2025".'),
            accessed: str('When the URL was read.'),
            file: str('A CSV or XLSX table: a path relative to the spec, an https:// link, or a Google Sheets link.'),
            sheet: str('Default sheet of an XLSX workbook.'),
            data: { description: 'The table itself: a list of rows (first row = header) or CSV text.', anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'array' } }] },
          },
          additionalProperties: false,
        },
      },
      facts: { type: 'object', description: 'The figures, by id. Write {{id}} in a text to show one.', additionalProperties: { $ref: '#/definitions/fact' } },
      slides: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          required: ['blocks'],
          properties: {
            blocks: {
              type: 'array',
              minItems: 1,
              items: {
                type: 'object',
                required: ['type'],
                properties: { type: { enum: Object.keys(BLOCKS), description: Object.values(BLOCKS).map((b) => `${b.type}: ${b.description}`).join('\n') } },
                allOf: blockSchemas(),
              },
            },
            tone: { enum: TONES },
            valign: { enum: VALIGNS, description: 'auto: title at the top, the rest centered.' },
            footer: { type: 'boolean', default: true, description: 'Untick to hide the footer (not allowed when the slide shows figures).' },
            notes: str('Speaker notes; not shown.'),
            comment: str('A note for the authors; not shown.'),
          },
          additionalProperties: false,
        },
      },
    },
    additionalProperties: false,
    definitions: DEFS,
  };
  // Keep the schema in step with what the linter accepts.
  for (const key of SPEC_KEYS) if (!schema.properties[key]) throw new Error(`schema: missing spec key ${key}`);
  for (const key of SLIDE_KEYS) if (!schema.properties.slides.items.properties[key]) throw new Error(`schema: missing slide key ${key}`);
  if (COMMON_PROPS.some((p) => !['type', 'align', 'comment'].includes(p))) throw new Error('schema: common props changed');
  return schema;
}
