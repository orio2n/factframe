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
  title: 'Test MCP',
  format: 'square',
  sources: {
    enquete: {
      title: 'Enquête de test',
      document: 'Jeu de données de test',
      data: [['mode', 'part'], ...parts],
    },
  },
  facts: { hybride: { source: 'enquete', cell: 'B2', unit: '%', label: 'en hybride' } },
  slides: [
    {
      blocks: [
        { type: 'title', size: 'm', title: 'Répartition' },
        { type: 'donut', series: { source: 'enquete', labels: `A2:A${parts.length + 1}`, values: `B2:B${parts.length + 1}`, unit: '%' } },
      ],
    },
    { blocks: [{ type: 'big-number', fact: 'hybride' }] },
  ],
});

test('serveur MCP factframe', async (t) => {
  const client = new Client({ name: 'factframe-test', version: '0.0.0' });
  await client.connect(new StdioClientTransport({
    command: process.execPath,
    args: [path.join(ROOT, 'bin', 'factframe-mcp.js')],
    stderr: 'pipe',
  }));
  t.after(() => client.close());

  await t.test('expose ses outils et ses instructions', async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((tool) => tool.name).sort(), ['check_infographic', 'get_guide', 'render_infographic']);
    assert.match(client.getInstructions() ?? '', /get_guide/);
    const render = tools.find((tool) => tool.name === 'render_infographic');
    assert.ok(render.inputSchema.properties.spec && render.inputSchema.properties.spec_path);
  });

  await t.test('get_guide renvoie la référence et le catalogue', async () => {
    const res = await client.callTool({ name: 'get_guide', arguments: {} });
    const text = res.content[0].text;
    assert.match(text, /Format de la spec/);
    assert.match(text, /bar-chart/);
    assert.match(text, /linkedin-portrait/);
  });

  await t.test('sans spec, l\'outil répond par une erreur lisible', async () => {
    const res = await client.callTool({ name: 'check_infographic', arguments: {} });
    assert.equal(res.isError, true);
    assert.match(res.content[0].text, /spec/);
  });

  await t.test('check_infographic lit les données intégrées et signale un total faux', { skip: NO_BROWSER }, async () => {
    const res = await client.callTool({
      name: 'check_infographic',
      arguments: { spec: inlineSpec([['Hybride', 54], ['Sur site', 31]]), previews: true },
    });
    assert.equal(res.structuredContent.ok, false);
    assert.ok(res.structuredContent.issues.some((i) => i.code === 'parts-sum'));
    assert.equal(res.content.filter((c) => c.type === 'image').length, 2);
  });

  await t.test('render_infographic refuse d\'exporter une spec en erreur', { skip: NO_BROWSER }, async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), 'factframe-mcp-'));
    const res = await client.callTool({
      name: 'render_infographic',
      arguments: { spec: inlineSpec([['Hybride', 54], ['Sur site', 31]]), out_dir: out, previews: false },
    });
    assert.equal(res.structuredContent.exported, false);
    assert.deepEqual(res.structuredContent.files, []);
  });

  await t.test('render_infographic exporte l\'exemple et renvoie les aperçus', { skip: NO_BROWSER }, async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), 'factframe-mcp-'));
    const res = await client.callTool({
      name: 'render_infographic',
      arguments: { spec_path: path.join(ROOT, 'examples', 'barometre-hybride', 'infographic.json'), out_dir: out },
    });
    const { ok, files } = res.structuredContent;
    assert.equal(ok, true);
    assert.ok(files.some((f) => f.endsWith('.pdf')));
    assert.equal(files.filter((f) => f.endsWith('.png')).length, 8);
    const note = await readFile(files.find((f) => f.endsWith('.sources.md')), 'utf8');
    assert.match(note, /modes\.csv › B2/);
    const images = res.content.filter((c) => c.type === 'image');
    assert.equal(images.length, 8);
    assert.equal(images[0].mimeType, 'image/png');
  });

  await t.test('une spec en ligne valide s\'exporte dans le dossier demandé', { skip: NO_BROWSER }, async () => {
    const out = await mkdtemp(path.join(os.tmpdir(), 'factframe-mcp-'));
    const res = await client.callTool({
      name: 'render_infographic',
      arguments: { spec: inlineSpec([['Hybride', 54], ['Sur site', 31], ['À distance', 15]]), out_dir: out, outputs: ['png'], previews: false },
    });
    assert.equal(res.structuredContent.ok, true, res.content[0].text);
    assert.deepEqual(res.structuredContent.files.map((f) => path.basename(f)).sort(), ['test-mcp-01.png', 'test-mcp-02.png', 'test-mcp.sources.json', 'test-mcp.sources.md']);
  });
});
