# factframe

**Des infographies dont chaque chiffre est vérifiable.**

factframe transforme une description JSON (des sources, des chiffres, des slides) en infographies prêtes à publier : carrousel LinkedIn, post carré, story, slide 16:9 ou A4. Chaque chiffre affiché est lu dans sa cellule Excel ou CSV, ou relié à la page précise d'une publication. Avant l'export, un linter vérifie les chiffres, les sources, les débordements de texte et les contrastes.

C'est le pendant « image fixe » d'HyperFrames : pensé pour qu'un agent comme Claude produise le contenu, et que l'outil garantisse la justesse, la constance du rendu et le bon format.

| | | |
|---|---|---|
| ![Couverture](docs/exemple-01.png) | ![Anneau](docs/exemple-03.png) | ![Barres](docs/exemple-04.png) |

*Extraits du carrousel d'exemple (`examples/barometre-hybride`). Données fictives.*

## Pourquoi

Les modèles qui « dessinent » une infographie inventent souvent les chiffres. Claude sait déjà écrire une infographie en HTML, mais rien ne garantit que ses chiffres correspondent à la source. factframe sépare les deux rôles :

- **l'agent** choisit le message, la structure et les blocs ;
- **factframe** lit les valeurs à la source, les formate, met en page, vérifie et exporte. Un chiffre sans source bloque l'export.

## Démarrage

```bash
npm install
node bin/factframe.js render examples/barometre-hybride/infographic.json
```

Les fichiers sortent dans `examples/barometre-hybride/out/` : un PNG par slide, un PDF (le format attendu par LinkedIn pour un carrousel), le HTML, et une **note de sources** qui liste chaque chiffre affiché avec sa valeur exacte et sa cellule.

Le rendu utilise Chromium : celui de Playwright s'il est installé, sinon Chrome ou Edge. À défaut : `npx playwright install chromium`.

## Commandes

```bash
factframe render <spec.json>   # vérifie puis exporte (PNG, PDF, HTML, note de sources)
factframe lint <spec.json>     # vérifie seulement ; --json pour les agents, --static sans navigateur
factframe blocks               # catalogue des blocs et de leurs propriétés
factframe formats              # formats d'export
factframe mcp                  # lance le serveur MCP (identique à factframe-mcp)
```

Options de `render` : `--out <dossier>`, `--format <nom>` pour décliner la même spec, `--png` / `--pdf` / `--html` pour choisir les sorties, `--force` pour exporter malgré des erreurs.

## La spec en bref

```json
{
  "title": "Baromètre du travail hybride 2026",
  "format": "linkedin-portrait",
  "sources": {
    "modes": { "title": "Baromètre 2026 — modes de travail", "file": "data/modes.csv" }
  },
  "facts": {
    "hybride":  { "source": "modes", "cell": "B2", "unit": "%", "label": "travaillent en hybride" },
    "sur_site": { "source": "modes", "cell": "B3", "unit": "%" },
    "ecart":    { "formula": "hybride - sur_site", "unit": "points" }
  },
  "slides": [
    { "blocks": [
      { "type": "title", "kicker": "Le constat", "title": "Plus d'un salarié sur deux travaille en hybride" },
      { "type": "pictogram", "fact": "hybride" },
      { "type": "donut", "series": { "source": "modes", "labels": "A2:A4", "values": "B2:B4", "unit": "%" } }
    ]}
  ]
}
```

- Un chiffre vient d'un **fichier** (`cell`, la valeur est lue dans le CSV ou le XLSX), d'une **publication** (`value` + `locator` : page, tableau) ou d'un **calcul** (`formula`, la valeur est calculée et la formule tracée).
- Dans les textes, un chiffre s'écrit `{{id}}`. Un nombre tapé à la main déclenche un avertissement.
- Le pied de chaque slide cite automatiquement les sources des chiffres qu'elle affiche.

La référence complète du format, les règles de design et la table des corrections du linter sont dans [le skill Claude](skills/factframe/SKILL.md).

## Blocs

`title` · `text` · `callout` · `big-number` · `stat-grid` · `pictogram` · `bar-chart` · `donut` · `comparison` · `steps` · `timeline` · `quote` · `sources`

## Ce que vérifie le linter

| Vérification | Niveau |
|---|---|
| Chiffre sans source, source inconnue, cellule vide ou non numérique | erreur |
| Valeur saisie différente de la cellule ou du calcul | erreur |
| Parts d'un anneau qui ne font pas 100 %, unités mélangées dans un graphique | erreur |
| Texte qui déborde de la slide, contraste insuffisant (WCAG) | erreur |
| Chiffre tapé en dur dans un texte, chiffre sans emplacement dans sa source | avertissement |
| Arrondis qui ne tombent pas juste, texte trop petit pour le mobile, slide trop dense | avertissement |

## Formats

| Nom | Taille | Usage |
|---|---|---|
| `linkedin-portrait` | 1080×1350 | carrousel LinkedIn, Instagram portrait |
| `square` | 1080×1080 | post carré |
| `story` | 1080×1920 | story, reel |
| `slide-16x9` | 1920×1080 | présentation |
| `a4-portrait` | A4 | impression (PNG ≈ 290 dpi, PDF vectoriel) |

## Utiliser avec Claude : le serveur MCP

Le serveur MCP local (stdio) expose trois outils :

| Outil | Rôle |
|---|---|
| `get_guide` | Format de la spec, règles de design, catalogue des blocs, formats. Claude le lit avant sa première spec. |
| `check_infographic` | Vérifie une spec sans rien écrire. Sur demande, renvoie l'image de chaque slide. |
| `render_infographic` | Vérifie puis exporte (PNG, PDF, HTML, note de sources). Renvoie les chemins des fichiers et un aperçu de chaque slide, pour que Claude regarde son travail avant de le livrer. |

La spec se passe soit par chemin (`spec_path`), soit directement en JSON (`spec`). Dans ce cas, une source peut porter son tableau (`"data": [["mode", "part"], ["Hybride", 54]]`) : un client sans accès aux fichiers, comme Claude Desktop, peut donc tout envoyer d'un bloc. Le navigateur reste ouvert entre deux appels : après le premier, une vérification prend moins d'une seconde.

Installer d'abord les dépendances (`npm install` dans le dossier du dépôt), puis :

**Claude Code**

```bash
claude mcp add factframe -- node /chemin/vers/factframe/bin/factframe-mcp.js
```

Ou installe le dépôt comme plugin Claude Code : `.claude-plugin/plugin.json` déclare à la fois le skill `factframe` et le serveur MCP.

**Claude Desktop** (`claude_desktop_config.json`)

```json
{
  "mcpServers": {
    "factframe": {
      "command": "node",
      "args": ["C:\\chemin\\vers\\factframe\\bin\\factframe-mcp.js"],
      "env": { "FACTFRAME_OUT_DIR": "C:\\Users\\moi\\Documents\\factframe" }
    }
  }
}
```

Une spec passée en JSON s'exporte dans `FACTFRAME_OUT_DIR/<titre>/` (par défaut `~/factframe/<titre>/`) ; une spec passée par chemin, dans `out/` à côté d'elle. `out_dir` permet de choisir.

Le serveur agit avec les droits de l'utilisateur : il lit les fichiers que cite la spec et écrit dans le dossier de sortie. Il est fait pour tourner en local, pas pour être exposé sur un réseau.

Sans MCP, le skill `skills/factframe` fait le même travail en passant par le CLI.

## Kit de marque

`"brand": "ma-marque.json"` remplace tout ou partie de [brands/default.json](brands/default.json) : couleurs (claires, sombres, séries de graphiques), polices (fichiers embarqués dans le rendu) et logo en pied de page. Le linter revérifie les contrastes.

## Feuille de route

- [x] Serveur MCP local (stdio)
- [ ] Serveur MCP hébergé (HTTP, authentification, fichiers servis en téléchargement) pour l'utiliser depuis Claude ou ChatGPT sans installation
- [ ] Courbes, cartes, bibliothèque d'icônes, blocs avant/après et top 10
- [ ] Export modifiable : SVG propre, PPTX, Figma
- [ ] Commande `init` et modèles de carrousels
- [ ] Plages nommées Excel et sources Google Sheets
- [ ] Pont vers HyperFrames pour animer une infographie

## Développement

```bash
npm test   # tests unitaires + un test de rendu dans le navigateur
```

`FACTFRAME_SKIP_BROWSER=1` saute le test qui lance Chromium ; `FACTFRAME_CHROME=<chemin>` force un exécutable.
