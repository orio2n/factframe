import { readFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { launchBrowser } from './browser.js';
import { FORMATS } from './formats.js';
import { run, slugify } from './pipeline.js';
import { formatBlocks, formatFormats, formatIssues } from './report.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { version } = JSON.parse(await readFile(path.join(ROOT, 'package.json'), 'utf8'));

const INSTRUCTIONS = `factframe produit des infographies et des carrousels (LinkedIn, Instagram, story, slide 16:9, A4) dont chaque chiffre est relié à sa source et vérifié avant l'export en PNG et PDF.
Méthode : appelle get_guide avant d'écrire ta première spec. Écris la spec, appelle check_infographic et corrige jusqu'à 0 erreur, puis appelle render_infographic et regarde les aperçus avant de livrer.
N'invente jamais un chiffre, une source, une URL ou un emplacement : sans source, demande-la à l'utilisateur ou retire le chiffre.`;

const MCP_WORKFLOW = `# factframe — guide pour le serveur MCP

Tu passes la spec aux outils de deux façons :
- **spec_path** : chemin absolu d'un fichier .json sur la machine du serveur. Les sources "file" se résolvent à partir de son dossier.
- **spec** : l'objet JSON directement. Les sources "file" se résolvent à partir de **base_dir**. Sans accès aux fichiers de l'utilisateur, mets les tableaux dans la spec avec "data" (voir plus bas) et indique l'origine des données avec "url" ou "document".

Boucle de travail :
1. **check_infographic** : vérifie tout (chiffres, sources, débordements, contrastes) sans rien écrire. Avec "previews": true, il renvoie aussi l'image de chaque slide.
2. Corrige chaque erreur et chaque avertissement, puis revérifie.
3. **render_infographic** : exporte les PNG, le PDF, le HTML et la note de sources, puis renvoie un aperçu de chaque slide. Regarde-les : le linter ne juge pas si une slide est claire.
4. Donne à l'utilisateur les chemins des fichiers et la note de sources.

## Données intégrées à la spec

Une source peut porter son tableau : la première ligne est l'en-tête, et "cell" se lit comme dans Excel (B2 = 2e colonne, 2e ligne).

\`\`\`json
"sources": {
  "enquete": {
    "title": "Titre exact de l'étude",
    "url": "https://…",
    "data": [["mode", "part"], ["Hybride", 54], ["Sur site", 31], ["À distance", 15]]
  }
}
\`\`\`

"data" accepte aussi un texte CSV. Ne recopie dans "data" que des valeurs lues dans la source citée.
`;

function resolveInput({ spec, spec_path: specPath, base_dir: baseDir }) {
  if (spec && specPath) throw new Error('Donne soit "spec", soit "spec_path", pas les deux.');
  if (specPath) return specPath;
  if (spec) return { spec, baseDir };
  throw new Error('Donne la spec : "spec" (objet JSON) ou "spec_path" (chemin d\'un fichier .json).');
}

function defaultOutDir(args) {
  if (args.spec_path) return path.join(path.dirname(path.resolve(args.spec_path)), 'out');
  const root = process.env.FACTFRAME_OUT_DIR ?? path.join(os.homedir(), 'factframe');
  return path.join(root, slugify(args.spec?.title ?? 'infographie'));
}

function previewContent(previews) {
  return previews.flatMap(({ slide, png }) => [
    { type: 'text', text: `Slide ${slide} :` },
    { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
  ]);
}

function failure(err) {
  return { isError: true, content: [{ type: 'text', text: `factframe : ${err.message}` }] };
}

const specInput = {
  spec: z.record(z.string(), z.any()).optional()
    .describe('La spec complète (title, format, sources, facts, slides). À donner si "spec_path" n\'est pas utilisé.'),
  spec_path: z.string().optional()
    .describe('Chemin absolu d\'un fichier de spec .json sur la machine du serveur. À donner si "spec" n\'est pas utilisé.'),
  base_dir: z.string().optional()
    .describe('Avec "spec" : dossier où résoudre les chemins relatifs des sources "file" et du kit de marque.'),
  format: z.enum(Object.keys(FORMATS)).optional()
    .describe('Remplace le format de la spec, pour décliner la même infographie.'),
};

export function createServer() {
  let browserPromise = null;
  const getBrowser = async () => {
    browserPromise ??= launchBrowser().catch((err) => {
      browserPromise = null;
      throw err;
    });
    const browser = await browserPromise;
    if (browser.isConnected()) return browser;
    browserPromise = null;
    return getBrowser();
  };

  const server = new McpServer({ name: 'factframe', version }, { instructions: INSTRUCTIONS });

  server.registerTool('get_guide', {
    title: 'Guide factframe',
    description: 'Renvoie le format de la spec, les règles de design, le catalogue des blocs, les formats et la table des corrections du linter. À lire avant d\'écrire une première spec.',
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async () => {
    try {
      const reference = await readFile(path.join(ROOT, 'skills', 'factframe', 'reference.md'), 'utf8');
      const text = `${MCP_WORKFLOW}\n${reference}\n## Catalogue des blocs\n\n\`\`\`\n${formatBlocks()}\n\`\`\`\n\n## Formats\n\n\`\`\`\n${formatFormats()}\n\`\`\`\n`;
      return { content: [{ type: 'text', text }] };
    } catch (err) {
      return failure(err);
    }
  });

  server.registerTool('check_infographic', {
    title: 'Vérifier une infographie',
    description: 'Vérifie une spec factframe sans rien exporter : chiffres reliés à leur source, valeurs conformes aux cellules, totaux, débordements de texte, contrastes, densité. Renvoie la liste des problèmes avec la correction à faire, et sur demande l\'aperçu de chaque slide.',
    inputSchema: {
      ...specInput,
      previews: z.boolean().optional().describe('Renvoie aussi une image de chaque slide (par défaut : non).'),
    },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async (args) => {
    try {
      const input = resolveInput(args);
      let browser = null;
      let note = '';
      try {
        browser = await getBrowser();
      } catch (err) {
        note = `\n\nNavigateur indisponible : seules les vérifications de chiffres et de sources ont été faites (${err.message.split('\n')[0]}).`;
      }
      const result = await run(input, {
        mode: 'lint', format: args.format, browser, staticOnly: !browser, previews: Boolean(args.previews && browser),
      });
      const verdict = result.ok ? 'Aucune erreur : la spec peut être exportée.' : 'Des erreurs bloquent l\'export : corrige-les puis revérifie.';
      return {
        content: [
          { type: 'text', text: `${formatIssues(result.issues)}\n\n${verdict}${note}` },
          ...previewContent(result.previews),
        ],
        structuredContent: { ok: result.ok, format: result.compiled.format.name, issues: result.issues },
      };
    } catch (err) {
      return failure(err);
    }
  });

  server.registerTool('render_infographic', {
    title: 'Exporter une infographie',
    description: 'Vérifie puis exporte une spec factframe : un PNG par slide, un PDF (le format d\'un carrousel LinkedIn), le HTML et une note de sources qui relie chaque chiffre affiché à sa cellule ou à sa page. Refuse d\'exporter tant que le linter trouve des erreurs. Renvoie les chemins des fichiers et un aperçu de chaque slide.',
    inputSchema: {
      ...specInput,
      out_dir: z.string().optional()
        .describe('Dossier de sortie. Par défaut : out/ à côté de la spec, ou ~/factframe/<titre>/ pour une spec passée en ligne.'),
      name: z.string().optional().describe('Nom des fichiers exportés (par défaut : dérivé du titre).'),
      outputs: z.array(z.enum(['png', 'pdf', 'html'])).optional()
        .describe('Sorties à produire (par défaut : toutes). La note de sources est toujours produite.'),
      force: z.boolean().optional()
        .describe('Exporte malgré les erreurs du linter. Seulement si l\'utilisateur le demande explicitement.'),
      previews: z.boolean().optional().describe('Renvoie l\'image de chaque slide (par défaut : oui).'),
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
  }, async (args) => {
    try {
      const input = resolveInput(args);
      const outputs = new Set(args.outputs ?? ['png', 'pdf', 'html']);
      const result = await run(input, {
        mode: 'render',
        format: args.format,
        out: args.out_dir ?? defaultOutDir(args),
        name: args.name,
        force: Boolean(args.force),
        png: outputs.has('png'),
        pdf: outputs.has('pdf'),
        html: outputs.has('html'),
        browser: await getBrowser(),
        previews: args.previews !== false,
      });
      const lines = [formatIssues(result.issues)];
      if (result.files.length) {
        lines.push('', 'Fichiers exportés :', ...result.files.map((f) => `- ${f}`));
      } else {
        lines.push('', 'Export annulé : des erreurs bloquent l\'export. Corrige-les (aperçus ci-dessous), puis relance.');
      }
      return {
        content: [{ type: 'text', text: lines.join('\n') }, ...previewContent(result.previews)],
        structuredContent: {
          ok: result.ok, exported: result.files.length > 0, format: result.compiled.format.name, issues: result.issues, files: result.files,
        },
      };
    } catch (err) {
      return failure(err);
    }
  });

  const close = async () => {
    const browser = await browserPromise?.catch(() => null);
    await browser?.close().catch(() => {});
    await server.close().catch(() => {});
  };
  return { server, close };
}

export async function startStdioServer() {
  const { server, close } = createServer();
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  process.stdin.on('close', shutdown);
  await server.connect(new StdioServerTransport());
}
