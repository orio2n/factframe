---
name: factframe
description: Crée des infographies et des carrousels sourcés (LinkedIn, Instagram, story, slide 16:9, A4) dont chaque chiffre est relié à sa source et vérifié par un linter avant l'export en PNG et PDF. À utiliser quand on demande une infographie, un carrousel LinkedIn, un visuel de chiffres clés, ou la synthèse visuelle d'une étude, d'un rapport, d'un fichier Excel ou CSV.
---

# factframe : des infographies dont chaque chiffre est vérifiable

Tu n'écris ni HTML ni coordonnées. Tu écris une **spec JSON** : des sources, des chiffres (« facts ») reliés à ces sources, puis des slides composées de blocs. factframe lit les chiffres dans leurs fichiers, met en page, vérifie tout dans un vrai navigateur, puis exporte.

La règle d'or : **aucun chiffre n'apparaît sans source.** Si un chiffre n'a pas de source, demande-la à l'utilisateur ou retire-le. N'invente jamais une valeur, une URL ou un emplacement.

**Avant d'écrire ta première spec, lis [reference.md](reference.md)** (dans le dossier de ce skill) : format de la spec, choix des blocs, règles de design et corrections du linter.

## Lancer l'outil

Si les outils MCP `factframe` sont disponibles (`get_guide`, `check_infographic`, `render_infographic`), utilise-les : ils renvoient directement l'aperçu de chaque slide. Sinon, passe par le CLI.

Le CLI se trouve deux dossiers au-dessus de ce skill : `<racine>/bin/factframe.js`, où `<racine>` est le dossier qui contient `skills/`.

```bash
node <racine>/bin/factframe.js blocks            # catalogue des blocs et de leurs propriétés
node <racine>/bin/factframe.js lint spec.json     # vérifie (ajoute --json pour un retour structuré)
node <racine>/bin/factframe.js render spec.json   # vérifie puis exporte dans out/
```

Si `<racine>/node_modules` n'existe pas, lance d'abord `npm install` dans `<racine>`. Le rendu utilise Chromium : celui de Playwright, ou Chrome/Edge installé sur la machine. Si aucun n'est trouvé, lance `npx playwright install chromium`.

## Méthode

1. **Rassembler les données.** Un fichier fourni (CSV, XLSX) : tu cites ses cellules. Une publication ou une page web : tu recopies la valeur et tu dis où elle se trouve. Un chiffre calculé (écart, évolution, total) : tu écris sa formule, tu ne fais pas le calcul toi-même.
2. **Écrire le message avant la forme.** Une phrase par slide : ce que le lecteur doit retenir. Elle devient le titre.
3. **Écrire la spec** (voir reference.md), à côté des fichiers de données.
4. **`lint`, puis corriger** jusqu'à 0 erreur. Traite aussi les avertissements : chacun signale un vrai défaut.
5. **`render`, puis regarder chaque PNG** avec l'outil de lecture d'image avant de livrer. Le linter vérifie les chiffres, les débordements et les contrastes ; il ne juge pas si la slide est claire.
6. **Livrer** les PNG (ou le PDF pour un carrousel LinkedIn) **et** la note de sources `*.sources.md`.
