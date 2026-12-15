# Référence factframe

Format de la spec, choix des blocs, règles de design et corrections du linter.

## Format de la spec

```json
{
  "title": "Baromètre du travail hybride 2026",
  "format": "linkedin-portrait",
  "locale": "fr-FR",
  "brand": "default",
  "footer": { "left": "Prénom Nom · Cabinet" },
  "sources": {
    "enquete": { "title": "Baromètre 2026, tableau 2", "short": "Baromètre 2026", "file": "data/enquete.xlsx" },
    "etude":   { "title": "Titre exact de la publication", "publisher": "Éditeur", "date": "2025-11", "url": "https://…", "accessed": "2026-12-15" }
  },
  "facts": {
    "hybride":   { "source": "enquete", "cell": "Résultats!B2", "unit": "%", "scale": 100, "label": "des salariés travaillent en hybride" },
    "reference": { "source": "etude", "value": 41.5, "unit": "%", "decimals": 1, "locator": "p. 3, tableau 1" },
    "ecart":     { "formula": "hybride - reference", "unit": "points" }
  },
  "slides": [
    { "tone": "accent", "valign": "between", "blocks": [ { "type": "title", "size": "xl", "title": "…" } ] },
    { "blocks": [ { "type": "title", "size": "m", "kicker": "Le constat", "title": "…" }, { "type": "big-number", "fact": "hybride" } ] }
  ]
}
```

**Sources.** Chaque source a un `title` lisible et un moyen de la vérifier : `file` (CSV ou XLSX, chemin relatif à la spec), `url`, ou `document` (source papier). `short` est le nom court affiché en pied de slide.

Une source peut aussi porter son tableau dans `data` : une liste de lignes (`[["mode", "part"], ["Hybride", 54]]`, première ligne = en-tête) ou un texte CSV. Les chiffres s'y lisent par `cell` comme dans un fichier. Ajoute alors `url` ou `document` pour dire d'où viennent ces données, et n'y recopie que des valeurs lues dans cette source.

**Chiffres (`facts`).**
- Source fichier : `cell` en notation Excel (`B3`, `Feuil1!B3`, `'Mon onglet'!B3`). La valeur est **lue dans la cellule** : n'écris pas `value`. Si Excel stocke un pourcentage en 0,54, ajoute `"scale": 100`.
- Source URL ou document : `value` (nombre) et `locator` (page, tableau, graphique ou paragraphe).
- Chiffre calculé : `formula` avec des identifiants de chiffres, des nombres, `+ - * /` et des parenthèses. Exemple d'évolution : `"(ca_2026 - ca_2025) / ca_2025 * 100"` avec `"unit": "%"` et `"sign": true`.
- Affichage : `unit` (`%`, `€`, `M€`, `points`, `jours`…), `decimals`, `prefix`, `sign` (affiche +/−), `label` (libellé par défaut).

**Dans les textes**, un chiffre s'écrit `{{id}}` et `**mot**` met en valeur. Ne tape jamais une statistique à la main : le linter le signale (`hard-number`). Les années et les petits nombres (« 3 leviers ») sont acceptés.

**Séries.** `bar-chart` et `donut` peuvent lire une plage entière : `"series": { "source": "enquete", "labels": "A2:A6", "values": "B2:B6", "unit": "%" }`.

**Slides.** `tone` : `default`, `accent` (couverture) ou `dark` (clôture). `valign` : `auto` par défaut (titre en haut, reste centré), `top`, `center`, `bottom`, `between`. Le pied de page (sources de la slide, auteur, numéro) est automatique.

## Choisir le bon bloc

Lance `factframe blocks` pour les propriétés exactes.

| Ce que tu montres | Bloc |
|---|---|
| Un seul chiffre fort | `big-number` (un par slide) |
| Une part d'une population (« 54 sur 100 ») | `pictogram` |
| Les parts d'un tout (2 à 6, total 100 %) | `donut` |
| Des quantités à comparer entre catégories | `bar-chart` (`sort: "desc"`, sauf catégories ordonnées) |
| Une évolution sur quelques périodes | `bar-chart` avec les périodes dans l'ordre (`sort: "none"`) |
| Deux groupes, ou avant/après | `comparison` |
| 2 à 6 chiffres clés de même rang | `stat-grid` |
| Un processus | `steps` |
| Une chronologie | `timeline` |
| Un témoignage | `quote` (avec `source`) |
| La phrase à retenir | `callout` |
| Le détail des sources | `sources` (dernière slide) |

## Règles de design

- **Une idée par slide.** Un titre, puis un ou deux blocs. Au-delà de 4 blocs ou d'environ 90 mots, découpe.
- **Le titre dit le message, pas le sujet** : « Le télétravail recule chez les cadres », pas « Télétravail des cadres ». Le `kicker` nomme la rubrique.
- **Carrousel LinkedIn** : 6 à 10 slides. Slide 1 en `tone: "accent"`, titre `xl`, une promesse claire. Une découverte par slide ensuite. Dernière slide en `tone: "dark"` avec méthode et bloc `sources`.
- **Mettre en avant une seule chose** : `highlight` sur une barre, `highlight` sur un côté du comparatif.
- **Titres de graphiques complets** : ce qui est mesuré, sur qui, en quelle unité.
- **Libellés courts** : moins de 30 caractères pour une barre ou une part.
- Les barres partent toujours de zéro et un graphique n'a qu'une unité : factframe l'impose.

## Corriger les retours du linter

| Code | Correction |
|---|---|
| `fact-no-source`, `unknown-source` | Relie le chiffre à une source existante. Sans source, retire-le. |
| `value-mismatch` | La cellule ou le calcul fait foi : retire `value`. |
| `fact-no-locator` | Ajoute où trouver le chiffre dans la publication. |
| `hard-number` | Déclare le chiffre dans `facts` et écris `{{id}}`. |
| `parts-sum` | Une part manque : ajoute-la, ou une part « Autres » sourcée. |
| `rounded-sum` | Passe à `"decimals": 1` ou signale l'arrondi dans `note`. |
| `mixed-units` | Sépare les mesures en deux blocs. |
| `overflow`, `overflow-x` | Raccourcis le texte, retire un bloc ou ajoute une slide. |
| `contrast` | Corrige les couleurs du kit de marque. |
| `font-too-small`, `too-many-words`, `too-many-items` | Simplifie la slide. |

N'utilise `--force` que si l'utilisateur le demande explicitement.

## Formats

`linkedin-portrait` 1080×1350 (carrousel, PDF à publier comme document) · `square` 1080×1080 · `story` 1080×1920 · `slide-16x9` 1920×1080 · `a4-portrait` (PNG ≈ 290 dpi, PDF vectoriel). L'option `--format` permet de décliner la même spec.

## Kit de marque

`"brand": "marque.json"` pointe vers un fichier qui remplace tout ou partie de `brands/default.json` : `colors` (`background`, `surface`, `text`, `muted`, `line`, `accent`, `onAccent`, `track`, `dim`, `series`), `dark`, `fonts`, `fontFiles`, `logo` (chemin relatif au fichier de marque). Relance `lint` après tout changement de couleurs : il vérifie les contrastes.
