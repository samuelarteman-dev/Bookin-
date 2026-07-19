# CLAUDE.md : Margin

App web personnelle de recommandation et de suivi de lecture. React + Vite + TypeScript, Tailwind v4, Netlify Functions, localStorage uniquement. La référence fonctionnelle complète est `SPEC.md` : lis-la avant de coder, applique-la sans la rediscuter.

## Commandes

- `npm run dev` : Vite seul (sans la fonction).
- `npx netlify dev` : front + fonction `/api/claude` en local. Utilise-le pour tout test d'appel IA.
- `npm run build` : `tsc -b && vite build`. Doit passer sans aucune erreur ni avertissement TypeScript avant de considérer quoi que ce soit comme fini.

## Stack : points critiques

- **Tailwind v4, configuration en CSS.** N'écris jamais de `tailwind.config.js`. Un seul point d'entrée : `@import "tailwindcss";` dans `src/styles/theme.css`, couleurs et polices dans la directive `@theme`. Plugin `@tailwindcss/vite` déclaré dans `vite.config.ts`.
- **Fonctions Netlify en ESM.** `netlify/functions/claude.mts`, syntaxe `import`/`export` exclusivement. N'écris jamais `require`.
- **Ordre des redirections `netlify.toml` non négociable** : `/api/*` vers les fonctions AVANT le repli `/*` vers `index.html`. Inverse-les et tous les appels API renvoient du HTML.
- Une seule fonction, des actions typées (`parse_import`, `recommend`, `explain`, `profile`). Les prompts système, les identifiants de modèles et `max_tokens` vivent dans la fonction, jamais côté client.
- Polices via Fontsource (`@fontsource/libre-caslon-text`, `@fontsource/source-sans-3`), importées dans `main.tsx`.

## Sécurité : non négociable

- La clé Anthropic vit dans la variable d'environnement Netlify `ANTHROPIC_API_KEY`, sans préfixe `VITE_`, lue à l'exécution par la fonction. Elle n'atteint jamais le navigateur, jamais le bundle, jamais le dépôt.
- Aucune clé en dur nulle part. `.env` dans `.gitignore` avant le premier commit.
- La fonction refuse toute action inconnue : pas de passe-plat générique vers l'API Anthropic.
- Open Library s'appelle en direct depuis le navigateur, sans clé et sans proxy.

## Modèles Claude

- Explications et parsing d'import : `claude-haiku-4-5`.
- Recommandations et portrait : `claude-sonnet-5`, avec `thinking: { type: "disabled" }` explicite (sinon la réflexion adaptative s'active et le budget de 10 s saute) et sans jamais passer `temperature` (rejeté par ce modèle). Repli documenté : `claude-sonnet-4-6`.
- SDK `@anthropic-ai/sdk` côté fonction avec `maxRetries: 0` et timeout 8 500 ms : la politique de retry appartient au client.

## Discipline des appels IA

- Tout appel renvoie du JSON strict, jamais de prose. Le prompt système l'exige sans préambule ni balises Markdown ; la fonction retire les clôtures de code éventuelles puis fait `JSON.parse` dans un `try/catch`.
- Réponses d'erreur normalisées : `{ ok: false, error: { code } }` avec `timeout`, `rate_limited`, `auth`, `upstream`, `bad_json`, `bad_request`.
- Retry : un seul, automatique, côté client, uniquement sur `bad_json` (avec `retryHint: true`). Tout le reste passe par un bouton « Réessayer ». Sur 429, gèle les boutons IA 60 secondes avec compte à rebours. Jamais plus d'un retry automatique par action.
- Anti-rafale : aucun appel IA sans action explicite. Verrou single-flight par action. Trente secondes minimum entre deux générations de la liste principale. La péremption s'affiche par badge, elle ne déclenche rien.
- Cache localStorage systématique pour les explications : clé `workKey|empreinte-du-portrait`. Une explication déjà générée ne se régénère jamais pour la même clé.
- Timeouts : 12 s côté client (`AbortController`), 8,5 s côté fonction. Les Netlify Functions meurent vers 10 s : dimensionne `max_tokens` en conséquence (voir `SPEC.md` §5).
- Le portrait ne se régénère automatiquement qu'à l'ouverture de l'écran Profil, jamais en tâche de fond.

## Données

- Clés localStorage séparées par domaine (`margin.meta`, `margin.library`, `margin.profile`, `margin.recs`, `margin.feed`, `margin.rejects`, `margin.prefs`, `margin.cache.explanations`). Chaque clé se valide par Zod indépendamment ; une clé corrompue se réinitialise sans toucher aux autres.
- `schemaVersion` global + chaîne de migrations pures dans `src/lib/migrate.ts`. Tout ajout de champ passe par une migration et un défaut Zod, y compris pour l'import JSON.
- Toute écriture passe par `storage.safeSet` : sur quota plein, purge le cache d'explications puis le vieux fil, retente, et n'efface jamais bibliothèque, profil, rejets, préférences ou méta.
- Toute recommandation persistée possède un `workKey` Open Library. Pas de work key, pas d'affichage.
- Hors ligne : tout le local fonctionne, les boutons IA se désactivent, aucune file d'attente de rejeu.

## Direction visuelle : néo-victorien lettré

- Fond crème, encre bleu de Prusse, moutarde en surlignage ponctuel, garance pour les erreurs. Les valeurs exactes vivent dans `@theme` (voir `SPEC.md` §13.1) : n'invente pas d'autres couleurs.
- Libre Caslon Text pour les titres, les titres d'œuvres en italique et le texte long généré par l'IA ; Source Sans 3 pour l'interface.
- Ornements en SVG inline (`stroke: currentColor`) : filets, arcs, fleurons. Aucune image de gravure raster.
- Interdits absolus : coins arrondis, ombres portées, dégradés, gris neutre de template SaaS, allure de tableau de bord. Angles droits partout.
- Texte long : mesure de 65 caractères maximum, hiérarchie typographique nette.
- Boutons rectangulaires filetés, cibles tactiles 44 px minimum, focus visible, contraste 4.5:1 minimum, navigation clavier complète, balises sémantiques.

## Microcopy : règles rédactionnelles

Applique ces règles à toute chaîne visible de l'interface ET aux prompts qui produisent du texte affiché (explications, portrait) :

- Tutoiement systématique.
- Aucun participe présent utilisé comme verbe ou gérondif. Jamais de « en utilisant », « permettant », « offrant ».
- Aucun anglicisme à la mode.
- Aucun mot stéréotypé de l'IA : « allier », « sublimer », « élégant », « style ».
- Guillemets français « » uniquement.
- Aucun tiret cadratin.
- Ton direct, chaleureux, franc. L'humour noir est permis.

## Vérification avant de conclure

1. `npm run build` : zéro erreur, zéro avertissement.
2. Déroule la definition of done de `SPEC.md` §14 point par point, preuve à l'appui (sortie de commande, extrait de réponse API, capture d'écran).
3. Aucune erreur console, responsive vérifié à 375, 768 et 1440 px.
4. Ne déclare jamais la tâche finie tant qu'un point échoue.
