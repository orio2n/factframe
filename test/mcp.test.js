import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const NO_BROWSER = Boolean(process.env.FACTFRAME_SKIP_BROWSER);

// A spec that carries its own data, as a client without file access would send it.
const inlineSpec = (parts) => ({
  title: 'MCP test',
  format: 'square',
  sources: {
    survey: {
      title: 'Test survey',
      document: 'Test data set',
      data: [['mode', 'share'], ...parts],
    },
  },
  facts: { hybrid: { source: 'survey', cell: 'B2', unit: '%', label: 'work hybrid' } },
  slides: [
    {
      blocks: [
        { type: 'title', size: 'm', title: 'Breakdown' },
        { type: 'donut', series: { source: 'survey', labels: `A2:A${parts.length + 1}`, values: `B2:B${parts.length + 1}`, unit: '%' } },
      ],
    },
    { blocks: [{ type: 'big-number', fact: 'hybrid' }] },
  ],
});

test('factframe MCP server', async (t) => {
  const client = new Client({ name: 'factframe-test', version: '0.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [path.join(ROOT, 'bin', 'factframe-mcp.js')],
    stderr: 'pipe',
  }));
  t.after(() => client.close());

  await t.test('lists its tools and instructions', async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), ['check_infographic', 'get_guide', 'get_template', 'render_infographic', 'search_icons']);
    assert.match(client.getInstructions() ?? '', /get_guide/);
    const render = tools.find((tool) => tool.name === 'render_infographic');
    assert.ok(render.inputSchema.properties.spec && render.inputSchema.properties.spec_path);
    assert.ok(render.inputSchema.properties.typography.enum.includes('editorial'));
  });

  await t.test('get_guide returns the reference and the catalogue', async () => {
    const res = await client.callTool({ name: 'get_guide', arguments: {} });
    const text = res.content[0].text;
    assert.match(text, /Spec format/);
    assert.match(text, /Typography presets/);
    assert.match(text, /line-chart/);
    assert.match(text, /Templates \(get_template\)/);
    assert.match(text, /bar-chart/);
    assert.match(text, /linkedin-portrait/);
  });

  await t.test('get_template returns a spec that checks clean', { skip: NO_BROWSER }, async () => {
    const res = await client.callTool({ name: 'get_template', arguments: { template: 'post', format: 'square' } });
    const { spec } = res.structuredContent;
    assert.ok(spec.sources.study.data);
    const check = await client.callTool({ name: 'check_infographic', arguments: { spec } });
    assert.equal(check.structuredContent.ok, true, check.content[0].text);
    assert.deepEqual(check.structuredContent.issues.map((i) => i.code), ['template-data']);
  });

  await t.test('search_icons finds icons by theme', async () => {
    const res = await client.callTool({ name: 'search_icons', arguments: { query: 'money', limit: 5 } });
    assert.equal(res.structuredContent.icons.length, 5);
    assert.ok(res.structuredContent.icons.every((i) => i.tags.includes('money') || i.name.includes('money')));
  });

  await t.test('without a spec, the tool answers with a readable error', async () => {
    const res = await client.callTool({ name: 'check_infographic', arguments: {} });
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /spec/);
  });

  await t.test('check_infographic reads embedded data and flags a wrong total', { skip: NO_BROWSER }, async () => {
    const res = await client.callTool({
      name: 'check_infographic',
      arguments: { spec: inlineSpec([['Hybrid', 54], ['On site', 31]]), typography: 'impact', previews: true },
    });
    assert.equal(res.structuredContent.ok, false);
    assert.equal(res.structuredContent.typography, 'impact');
    assert.ok(res.structuredContent.issues.some((i) => i.code === 'parts-sum'));
    assert.equal(res.content.filter((c) => c.type === 'image').length, 2);
  });

  await t.test('render_infographic refuses to export a spec with errors', { skip: NO_BROWSER }, async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), 'factframe-mcp-'));
    const res = await client.callTool({
      name: 'render_infographic',
      arguments: { spec: inlineSpec([['Hybrid', 54], ['On site', 31]]), out_dir: out, previews: false },
    });
    assert.equal(res.structuredContent.exported, false);
    assert.deepEqual(res.structuredContent.files, []);
  });

  await t.test('render_infographic exports the example and returns previews', { skip: NO_BROWSER }, async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), 'factframe-mcp-'));
    const res = await client.callTool({
      name: 'render_infographic',
      arguments: { spec_path: path.join(ROOT, 'examples', 'hybrid-work-survey', 'infographic.json'), out_dir: out },
    });
    const { ok, files } = res.structuredContent;
    assert.equal(ok, true);
    assert.ok(files.some((f) => f.endsWith('.pdf')));
    assert.equal(files.filter((f) => f.endsWith('.png')).length, 9);
    const note = await readFile(files.find((f) => f.endsWith('.sources.md')), 'utf8');
    assert.match(note, /modes\.csv › B2/);
    const images = res.content.filter((c) => c.type === 'image');
    assert.equal(images.length, 9);
    assert.equal(images[0].mimeType, 'image/png');
  });

  await t.test('a valid inline spec is exported to the requested folder', { skip: NO_BROWSER }, async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), 'factframe-mcp-'));
    const res = await client.callTool({
      name: 'render_infographic',
      arguments: { spec: inlineSpec([['Hybrid', 54], ['On site', 31], ['Remote', 15]]), out_dir: out, outputs: ['png'], previews: false },
    });
    assert.equal(res.structuredContent.ok, true, res.content[0].text);
    assert.deepEqual(res.structuredContent.files.map((f) => path.basename(f)).sort(), ['mcp-test-01.png', 'mcp-test-02.png', 'mcp-test.sources.json', 'mcp-test.sources.md']);
  });
});
