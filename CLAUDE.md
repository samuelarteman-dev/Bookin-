# CLAUDE.md : Bookiné

App web personnelle de recommandation et de suivi de lecture (ex-Margin, renommée Bookiné). React + Vite + TypeScript, Tailwind v4, Netlify Functions, localStorage uniquement. La référence fonctionnelle complète est `SPEC.md` : lis-la avant de coder, applique-la sans la rediscuter.

## Commandes

- `npm run dev` : Vite seul (sans la fonction).
- `npx netlify dev` : front + fonction `/api/claude` en local. Utilise-le pour tout test d'appel IA.
- `npm run build` : `tsc -b && vite build`. Doit passer sans aucune erreur ni avertissement TypeScript avant de considérer quoi que ce soit comme fini.

## Stack : points critiques

- **Tailwind v4, configuration en CSS.** N'écris jamais de `tailwind.config.js`. Un seul point d'entrée : `@import "tailwindcss";` dans `src/styles/theme.css`, couleurs, ombres, rayons, durées et polices dans la directive `@theme`. Plugin `@tailwindcss/vite` déclaré dans `vite.config.ts`.
- **Fonctions Netlify en ESM.** `netlify/functions/claude.mts`, syntaxe `import`/`export` exclusivement. N'écris jamais `require`.
- **Ordre des redirections `netlify.toml` non négociable** : `/api/*` vers les fonctions AVANT le repli `/*` vers `index.html`. Inverse-les et tous les appels API renvoient du HTML.
- Une seule fonction, des actions typées (`parse_import`, `recommend`, `explain`, `profile`, `chat`). Les prompts système, les identifiants de modèles et `max_tokens` vivent dans la fonction, jamais côté client.
- Polices via Fontsource (`@fontsource/libre-caslon-text`, `@fontsource/source-sans-3`), importées dans `main.tsx`, `font-display: swap` par défaut.
- Icônes d'interface via `lucide-react` (verdicts, onglets, poubelle). Les ornements restent des SVG maison.

## Sécurité : non négociable

- La clé Anthropic vit dans la variable d'environnement Netlify `ANTHROPIC_API_KEY`, sans préfixe `VITE_`, lue à l'exécution par la fonction. Elle n'atteint jamais le navigateur, jamais le bundle, jamais le dépôt.
- Aucune clé en dur nulle part. `.env` dans `.gitignore` avant le premier commit.
- La fonction refuse toute action inconnue : pas de passe-plat générique vers l'API Anthropic.
- Open Library s'appelle en direct depuis le navigateur, sans clé et sans proxy.

## Modèles Claude

- Explications, parsing d'import et conversation (`chat`) : `claude-haiku-4-5`. Sur `explain` et `chat`, `temperature: 1.0` explicite (c'est le plafond de l'API et sa valeur par défaut : la variabilité vient des leviers structurels, pas de ce réglage).
- Recommandations et portrait : `claude-sonnet-5`, avec `thinking: { type: "disabled" }` explicite (sinon la réflexion adaptative s'active et le budget de 10 s saute) et sans jamais passer `temperature` (rejeté par ce modèle). Repli documenté : `claude-sonnet-4-6`.
- SDK `@anthropic-ai/sdk` côté fonction avec `maxRetries: 0` et timeout 11 000 ms : la politique de retry appartient au client.
- Le portrait est borné pour tenir le délai : verdicts plafonnés aux 120 plus récents côté client, deux paragraphes de 80 à 120 mots exigés par le prompt.

## Discipline des appels IA

- Tout appel renvoie du JSON strict, jamais de prose. Le prompt système l'exige sans préambule ni balises Markdown et impose l'échappement `\n` dans les chaînes ; la fonction retire les clôtures de code éventuelles, tente `JSON.parse`, et en cas d'échec applique une réparation déterministe des caractères de contrôle bruts dans les chaînes avant de retenter. `stop_reason === "max_tokens"` avec JSON cassé donne le code `truncated`, pas `bad_json`. Les tirets cadratins que le modèle glisse malgré l'interdit deviennent des virgules dans tout texte affiché.
- Réponses d'erreur normalisées : `{ ok: false, error: { code } }` avec `timeout`, `rate_limited`, `auth`, `upstream`, `bad_json`, `bad_request`, `truncated`. Côté client s'ajoutent `offline`, `lean`, `ol_unreachable`, `guard` (silencieux) et `not_enough_rated`. Chaque code a son message dédié dans `src/lib/labels.ts` : jamais deux cas distincts sous le même message flou.
- Retry : un seul, automatique, côté client, uniquement sur `bad_json` (avec `retryHint: true`). Tout le reste passe par un bouton « Réessayer ». Sur 429, gèle les boutons IA 60 secondes avec compte à rebours. Jamais plus d'un retry automatique par action.
- Anti-rafale : aucun appel IA sans action explicite. Verrou single-flight par action. Trente secondes minimum entre deux générations de la liste principale. La péremption s'affiche par badge, elle ne déclenche rien.
- Cache localStorage systématique : explications (clé `workKey|empreinte-du-portrait`) et réponses de conversation (clé `workKey|fnv1a(question normalisée)`). Une sortie déjà générée ne se régénère jamais pour la même clé.
- Anti-répétition des explications : les trois dernières notes partent dans le payload comme contre-exemples et l'angle d'attaque tourne (`kinship`, `contrast`, `text`, `reader`).
- Conversation : contexte minimal (livre, note de marge, portrait, historique du fil), jamais la bibliothèque entière. Plafond de dix messages par fil, appliqué côté client ET refusé côté fonction.
- Timeouts : 12 s côté client (`AbortController`), 11 s côté fonction. **La fonction répond en flux** : un espace part immédiatement puis chaque seconde (préfixe invisible pour `JSON.parse`), le JSON final clôt le flux. C'est ce qui la soustrait au couperet synchrone de Netlify (~10 s) pendant que le modèle écrit : le portrait Sonnet prend 9 à 11 s en réel. Ne reviens jamais à une réponse non flux sans re-mesurer.
- Le portrait ne se régénère automatiquement qu'à l'ouverture de l'écran Profil, jamais en tâche de fond.

## Données

- Clés localStorage séparées par domaine (`margin.meta`, `margin.library`, `margin.profile`, `margin.recs`, `margin.feed`, `margin.rejects`, `margin.prefs`, `margin.cache.explanations`, `margin.threads`, `margin.cache.chat`). Le préfixe historique `margin.` est conservé volontairement : le renommer détruirait les données existantes. Chaque clé se valide par Zod indépendamment ; une clé corrompue se réinitialise sans toucher aux autres.
- `schemaVersion` global (actuellement 3) + chaîne de migrations pures dans `src/lib/migrate.ts` (v1→v2 : fils de conversation ; v2→v3 : personnalisation à quatre axes). Tout ajout de champ passe par une migration et un défaut Zod, y compris pour l'import JSON. L'enveloppe d'export garde `app: "margin"` comme identifiant interne de format ; le fichier se nomme `bookine-export-AAAA-MM-JJ.json`.
- Toute écriture passe par `storage.safeSet` : sur quota plein, purge les caches d'explications et de conversation puis le vieux fil, retente, et n'efface jamais bibliothèque, profil, rejets, préférences ou méta.
- Suppression d'un livre : confirmation par modale, retrait immédiat persisté, annulation possible six secondes, cascade sur les caches et le fil de conversation du `workKey`, signal +1 si le livre était noté.
- Préférences à quatre axes (`audacity`, `density`, `pace`, `length`). Un axe au neutre (« peu importe ») n'est pas envoyé dans le prompt de recommandation. Chaque lot mémorise les quatre axes pour dériver la péremption.
- Toute recommandation persistée possède un `workKey` Open Library. Pas de work key, pas d'affichage.
- Hors ligne : tout le local fonctionne, les boutons IA se désactivent, aucune file d'attente de rejeu.

## Direction visuelle : néo-victorien lettré, incarné

- Fond crème, encre bleu de Prusse, moutarde en surlignage ponctuel, garance pour les erreurs. Les valeurs exactes vivent dans `@theme` (voir `SPEC.md` §13.1) : n'invente pas d'autres couleurs.
- Profondeur et matière : les cartes vivent sur la surface `paper-raised`, un cran plus clair que le fond, avec deux niveaux d'ombre chaude teintée terre d'ombre (`--shadow-card`, `--shadow-card-hover`). Jamais d'ombre grise qui salit le crème, jamais d'ombre dure.
- Rayons modérés et cohérents : `--radius-card` (6 px) et `--radius-chip` (4 px). Ni angles vifs partout, ni pastilles, sauf les vraies pastilles (filtres, segments) qui assument le `rounded-full`.
- Mouvement : courbe `--ease-natural`, durées de 150 à 250 ms, jamais au-delà de 300. Toute action produit un retour visuel immédiat (pression, survol, bascule). `prefers-reduced-motion` désactive tout.
- Chargements en squelettes qui reprennent la forme du contenu attendu (composants `Skeleton`), jamais un texte « chargement ». Le `Spinner` ne sert qu'aux progressions d'import.
- Bibliothèque en grille : deux colonnes sur mobile, la couverture domine, puces de statut et de verdict en couleur sur la carte. Recherche dès vingt livres, filtres en pastilles horizontales.
- États vides : une phrase + un bouton qui fait l'action + un ornement discret. Jamais une phrase orpheline.
- Libre Caslon Text pour les titres, les titres d'œuvres en italique et le texte long généré par l'IA ; Source Sans 3 pour l'interface.
- Ornements en SVG inline (`stroke: currentColor`) : filets, arcs, fleurons. Aucune image de gravure raster.
- Interdits : dégradés, transparence dépolie, mode sombre, gris neutre de template SaaS, allure de tableau de bord, animations qui retardent l'action.
- Texte long : mesure de 65 caractères maximum, hiérarchie typographique nette.
- Cibles tactiles 44 px minimum, focus visible, contraste 4.5:1 minimum (vérifié par calcul : minimum de la palette 5.10:1), navigation clavier complète, balises sémantiques, `aria-label` sur tout contrôle iconographique.

## Microcopy : règles rédactionnelles

Applique ces règles à toute chaîne visible de l'interface ET aux prompts qui produisent du texte affiché (explications, portrait, conversation) :

- Tutoiement systématique.
- Aucun participe présent utilisé comme verbe ou gérondif. Jamais de « en utilisant », « permettant », « offrant ».
- Aucun anglicisme à la mode.
- Aucun mot stéréotypé de l'IA : « allier », « sublimer », « élégant », « style », « plonger », « univers », « incontournable », « pépite ».
- Guillemets français « » uniquement.
- Aucun tiret cadratin.
- Aucune formule d'ouverture récurrente dans les textes IA. « Ce livre te plaira parce que » est interdit.
- Le nom d'aucune personnalité réelle comme modèle de voix : la voix est celle de l'app, elle n'imite personne. Les auteurs et titres des livres se citent librement.
- Ton direct, chaleureux, franc. L'humour noir est permis.
- Voix des explications et de la conversation : lettré exalté (voir `SPEC.md` §13.5) : emphase assumée, registre qui monte et redescend, digression érudite qui retombe, autodérision, phrases très inégales, franchise sur les défauts.

## Vérification avant de conclure

1. `npm run build` : zéro erreur, zéro avertissement.
2. Déroule la definition of done de `SPEC.md` §14 point par point, preuve à l'appui (sortie de commande, extrait de réponse API, capture d'écran).
3. Aucune erreur console, responsive vérifié à 375, 768 et 1440 px.
4. Ne déclare jamais la tâche finie tant qu'un point échoue.
