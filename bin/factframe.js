#!/usr/bin/env node
import path from 'node:path';
import { parseArgs } from 'node:util';
import { describeBlocks } from '../src/blocks/index.js';
import { FORMATS } from '../src/formats.js';
import { run } from '../src/pipeline.js';
import { formatBlocks, formatFormats, formatIssues } from '../src/report.js';

const HELP = `factframe — infographies sourcées, vérifiées, exportées en PNG et PDF

Usage
  factframe render <spec.json> [options]   Vérifie puis exporte (PNG + PDF + HTML + note de sources)
  factframe lint <spec.json> [options]     Vérifie seulement (chiffres, sources, débordements, contrastes)
  factframe blocks [--json]                Catalogue des blocs et de leurs propriétés
  factframe formats [--json]               Formats d'export disponibles
  factframe mcp                            Lance le serveur MCP (stdio) pour Claude et autres clients

Options
  --out <dossier>     Dossier de sortie (par défaut : out/ à côté de la spec)
  --format <nom>      Remplace le format de la spec (voir « factframe formats »)
  --name <nom>        Nom des fichiers exportés (par défaut : titre de la spec)
  --png / --pdf / --html   N'exporter que ces sorties (par défaut : toutes)
  --force             Exporter malgré des erreurs du linter (déconseillé)
  --static            lint sans navigateur : chiffres et sources seulement
  --json              Sortie JSON (pour les agents)
`;

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      out: { type: 'string' },
      format: { type: 'string' },
      name: { type: 'string' },
      png: { type: 'boolean' },
      pdf: { type: 'boolean' },
      html: { type: 'boolean' },
      force: { type: 'boolean' },
      static: { type: 'boolean' },
      json: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command, specPath] = positionals;
  const print = (data) => process.stdout.write(`${typeof data === 'string' ? data : JSON.stringify(data, null, 2)}\n`);

  if (!command || values.help) return print(HELP);

  if (command === 'blocks') return print(values.json ? describeBlocks() : formatBlocks());
  if (command === 'formats') return print(values.json ? FORMATS : formatFormats());

  if (command === 'mcp') {
    const { startStdioServer } = await import('../src/mcp.js');
    return startStdioServer();
  }

  if (command !== 'render' && command !== 'lint') {
    process.exitCode = 2;
    return print(`Commande inconnue « ${command} ».\n\n${HELP}`);
  }
  if (!specPath) {
    process.exitCode = 2;
    return print(`Indique le fichier de spec : factframe ${command} <spec.json>`);
  }

  const only = values.png || values.pdf || values.html;
  const result = await run(specPath, {
    mode: command,
    out: values.out,
    format: values.format,
    name: values.name,
    force: values.force,
    staticOnly: command === 'lint' && values.static,
    png: only ? Boolean(values.png) : true,
    pdf: only ? Boolean(values.pdf) : true,
    html: only ? Boolean(values.html) : true,
  });
  process.exitCode = result.ok ? 0 : 1;

  if (values.json) {
    return print({ ok: result.ok, format: result.compiled.format.name, issues: result.issues, files: result.files });
  }
  const rel = (f) => path.relative(process.cwd(), f) || f;
  const lines = [`factframe ${command} — ${rel(result.compiled.file)} (${result.compiled.format.name})`, '', formatIssues(result.issues, { color: process.stdout.isTTY })];
  if (result.files.length) {
    lines.push('', 'Fichiers exportés :', ...result.files.map((f) => `  ${rel(f)}`));
  } else if (command === 'render' && !result.ok) {
    lines.push('', 'Export annulé : corrige les erreurs ci-dessus (ou --force pour exporter quand même).');
  }
  return print(lines.join('\n'));
}

main().catch((err) => {
  process.exitCode = 2;
  process.stderr.write(`factframe : ${err.message}\n`);
});
