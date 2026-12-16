import { barChart, donut } from './charts.js';
import { lineChart } from './line-chart.js';
import { bigNumber, comparison, pictogram, statGrid } from './figures.js';
import { ranking, table } from './tables.js';
import { callout, quote, sources, steps, text, timeline, title } from './text-blocks.js';

/** Props every block accepts on top of its own. */
export const COMMON_PROPS = ['type', 'align', 'comment'];

export const BLOCKS = Object.fromEntries(
  [title, text, callout, bigNumber, statGrid, pictogram, barChart, lineChart, donut, table, ranking, comparison, steps, timeline, quote, sources]
    .map((block) => [block.type, block]),
);

/** Catalogue description, for the CLI and for agents. */
export function describeBlocks() {
  return Object.values(BLOCKS).map(({ type, description, props }) => ({
    type,
    description,
    props: Object.fromEntries(Object.entries(props).map(([name, p]) => [name, {
      type: p.type,
      required: Boolean(p.required),
      ...(p.values ? { values: p.values } : {}),
      ...(p.desc ? { desc: p.desc } : {}),
    }])),
  }));
}
