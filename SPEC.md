# SPEC : Bookiné

Spécification complète issue de l'interview du 19 juillet 2026, révisée lors de la refonte du 20 juillet 2026 (Margin devient Bookiné). Ce document est la référence unique. Toute décision ci-dessous a été tranchée avec le propriétaire du projet ; ne les rediscute pas, applique-les.

---

## 1. Vue d'ensemble

Bookiné (mot-valise entre « bouquiner » et « book », accent aigu sur le e final) est une app web personnelle de recommandation et de suivi de lecture. L'utilisateur enregistre ses livres avec un verdict, l'IA analyse ses goûts et propose des lectures vérifiées contre Open Library. Usage solo, aucun compte, aucune base de données : tout vit dans le localStorage du navigateur.

Principes non négociables :

1. **Zéro livre inventé à l'écran.** Toute recommandation affichée possède un work key Open Library valide.
2. **Zéro appel IA sans action explicite.** Aucune régénération automatique en cascade.
3. **L'app ne casse jamais.** Toute erreur produit un message clair, jamais un écran blanc.
4. **Les données de l'utilisateur sont sacrées.** Le cache est sacrifiable, la bibliothèque jamais.

---

## 2. Stack technique

| Élément | Choix |
|---|---|
| Front | React 18 + Vite + TypeScript, `react-router-dom` pour les 4 routes |
| CSS | Tailwind v4. Pas de `tailwind.config.js`. `@import "tailwindcss";` + directive `@theme`. Plugin `@tailwindcss/vite` dans `vite.config.ts` |
| Validation | Zod (schémas de données, migrations, import JSON) |
| Polices | Fontsource : `@fontsource/libre-caslon-text` (400, 400 italic, 700) et `@fontsource/source-sans-3` (400, 600), importées dans `main.tsx` |
| Hébergement | Netlify. Fonction unique `netlify/functions/claude.mts` en ESM (`import`/`export`, jamais `require`) |
| SDK serveur | `@anthropic-ai/sdk` dans la fonction, avec `maxRetries: 0` (la politique de retry nous appartient) et timeout par requête à 11 000 ms, sous les 12 s du client. La fonction répond en flux (voir §5) pour échapper au couperet synchrone Netlify |
| Open Library | Appels directs depuis le navigateur, sans clé |

### 2.1 Modèles Claude (vérifiés le 19/07/2026 sur la documentation Anthropic)

| Usage | Modèle | Notes |
|---|---|---|
| Explications (« pourquoi ce livre ») | `claude-haiku-4-5` | Alias stable de `claude-haiku-4-5-20251001`. 1 $/5 $ par MTok. `temperature: 1.0` explicite (plafond et défaut de l'API : la variabilité vient des leviers structurels du prompt) |
| Conversation sur une reco (`chat`) | `claude-haiku-4-5` | Réponses courtes, même voix que les explications, `temperature: 1.0` |
| Parsing d'import | `claude-haiku-4-5` | Tâche mécanique, le modèle rapide suffit |
| Recommandations + portrait | `claude-sonnet-5` | Génération courante, 3 $/15 $ par MTok. **Deux pièges** : la réflexion adaptative est active par défaut, la désactiver avec `thinking: { type: "disabled" }` pour tenir le budget de 10 s ; tout `temperature` non standard renvoie une erreur 400, ne jamais passer ce paramètre |
| Repli documenté | `claude-sonnet-4-6` | Toujours actif. Si `claude-sonnet-5` pose problème, ce repli fonctionne sans le paramètre `thinking` |

L'identifiant `claude-sonnet-4-6` demandé initialement n'est pas obsolète mais n'est plus la génération courante ; `claude-sonnet-5` est retenu au même tarif. Les constantes de modèles vivent dans la fonction Netlify, jamais côté client.

### 2.2 Netlify

`netlify.toml` obligatoire, avec cet ordre de redirections (non négociable, sinon les appels API atterrissent dans `index.html`) :

```toml
[build]
  command = "npm run build"
  publish = "dist"

[functions]
  directory = "netlify/functions"

[[redirects]]
  from = "/api/*"
  to = "/.netlify/functions/:splat"
  status = 200

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

Secrets : la clé vit dans la variable d'environnement Netlify `ANTHROPIC_API_KEY`, sans préfixe `VITE_`, lue à l'exécution par la fonction. Elle n'atteint jamais le navigateur. `.env` dans `.gitignore` avant le premier commit.

Commandes : `npm run dev` (Vite seul), `npx netlify dev` (front + fonction en local), `npm run build` (`tsc -b && vite build`, zéro erreur ni avertissement TypeScript exigé).

---

## 3. Modèle de données définitif

Identifiants en anglais dans le code, libellés en français dans l'interface.

```ts
export const SCHEMA_VERSION = 3;

export type BookStatus = "to_read" | "reading" | "finished";
export type Verdict = "loved" | "disliked" | "abandoned";
export type Audacity = "safe" | "balanced" | "bold";
export type Density = "easy" | "any" | "demanding";
export type Pace = "fast" | "any" | "slow";
export type Length = "short" | "any" | "long";
export type BookOrigin = "manual" | "import" | "recommendation";

export interface OpenLibraryRef {
  workKey: string;          // « /works/OL45804W »
  coverId: number | null;   // cover_i de la recherche OL
  olTitle: string;          // titre du work selon OL : usage interne (matching, débogage), jamais affiché
}

export interface Book {
  id: string;                 // crypto.randomUUID(), identité canonique
  title: string;              // appellation affichée, souvent francophone
  author: string;
  status: BookStatus;
  verdict: Verdict | null;    // obligatoire quand status === "finished"
  verdictNote: string | null; // le « pourquoi », injecté tel quel dans les prompts
  abandonedAt: string | null; // texte libre court (« page 120 », « 35 % »), seulement si verdict === "abandoned"
  addedAt: string;            // ISO 8601
  finishedAt: string | null;  // date du verdict
  ol: OpenLibraryRef | null;  // null autorisé : livre saisi ou importé sans correspondance OL
  origin: BookOrigin;
}

export interface ReaderProfile {
  text: string;               // deux paragraphes
  generatedAt: string;
  ratedCount: number;         // nombre de livres notés au moment de la génération
  signalSeq: number;          // valeur du compteur de signaux à la génération
  fingerprint: string;        // fnv1a(text), calculée à l'enregistrement
}

export interface Recommendation {
  id: string;                 // uuid interne
  title: string;              // appellation IA affichée
  author: string;
  ol: OpenLibraryRef;         // obligatoire : une reco non vérifiée n'est jamais persistée
  status: "active" | "archived" | "rejected" | "added";
}

export interface RecoBatch {
  id: string;
  kind: "main" | "contextual";
  generatedAt: string;
  audacity: Audacity;
  density: Density;                 // réglages au moment de la génération,
  pace: Pace;                       // pour dériver la péremption
  length: Length;
  context: string | null;           // l'envie du moment, si kind === "contextual"
  profileFingerprint: string | null; // null tant qu'aucun portrait n'existe
  signalSeq: number;                // compteur de signaux à la génération
  items: Recommendation[];
}

export interface Rejection {
  workKey: string;            // clé de la liste noire
  title: string;
  author: string;
  reason: string | null;
  rejectedAt: string;
}

/** Personnalisation à quatre axes. « any » = « peu importe » : l'axe n'est pas envoyé au prompt. */
export interface Prefs {
  audacity: Audacity;         // défaut : "balanced" ; Valeur sûre · Équilibré · Sors-moi de ma zone
  density: Density;           // défaut : "any" ; Facile à lire · Peu importe · Exigeant
  pace: Pace;                 // défaut : "any" ; Ça avance vite · Peu importe · Lent et contemplatif
  length: Length;             // défaut : "any" ; Court (moins de 250 pages) · Peu importe · Long
}

/** Fil de conversation par recommandation (clé : workKey). */
export type ChatRole = "user" | "assistant";
export interface ChatMessage { role: ChatRole; text: string; at: string; }
export interface ChatThread { messages: ChatMessage[]; }   // plafond : 10 messages
export type ThreadsState = Record<string, ChatThread>;

export interface Meta {
  schemaVersion: number;
  signalSeq: number;              // compteur monotone, voir 3.2
  lastMainGenAt: string | null;   // anti-rafale : délai minimal entre deux générations
  profileAutoTriedAtCount: number | null; // dernier ratedCount où la régénération auto a été tentée
}
```

Précisions sémantiques :

- Le statut « lu » (`finished`) signifie « lecture close » : terminée ou abandonnée. Le verdict dit comment. Un abandon est donc un livre `finished` avec `verdict: "abandoned"`.
- Dédoublonnage : par `ol.workKey` quand il existe, sinon par couple titre + auteur normalisés (voir 7.2).
- Un livre sans `ol` peut exister en bibliothèque ; une recommandation sans `ol` n'existe pas.

### 3.1 Clés localStorage (séparées par domaine)

| Clé | Contenu | Statut |
|---|---|---|
| `margin.meta` | `Meta` | Sacré |
| `margin.library` | `Book[]` | Sacré |
| `margin.profile` | `ReaderProfile \| null` | Sacré |
| `margin.recs` | `{ main: RecoBatch \| null, contextual: RecoBatch \| null }` | Sacré |
| `margin.feed` | `RecoBatch[]` (archive chronologique) | Plafonné à 300 items au total ; on retire les lots les plus anciens |
| `margin.rejects` | `Rejection[]` | Sacré |
| `margin.prefs` | `Prefs` | Sacré |
| `margin.cache.explanations` | `Record<string, { text: string, lastUsedAt: string }>` | Sacrifiable, plafonné à 200 entrées, éviction par `lastUsedAt` |
| `margin.threads` | `ThreadsState` | Plafonné à 30 fils, éviction par ancienneté du dernier message |
| `margin.cache.chat` | `Record<string, { text: string, lastUsedAt: string }>` (clé `workKey\|fnv1a(question normalisée)`) | Sacrifiable, plafonné à 200 entrées |

Le préfixe historique `margin.` est conservé volontairement après le renommage en Bookiné : le changer détruirait les données existantes. Chaque clé est lue et validée indépendamment par Zod (valeurs par défaut sur les champs manquants). Une clé corrompue est réinitialisée à sa valeur par défaut avec un avertissement console, sans toucher aux autres.

### 3.2 Le compteur de signaux (`signalSeq`)

`meta.signalSeq` s'incrémente à chaque événement qui change le goût exprimé : verdict posé, verdict modifié, note « pourquoi » modifiée, page d'abandon modifiée. Il ne bouge pas sur un simple changement de statut, un rejet ou une réhabilitation.

Il sert à dériver la péremption sans aucun stockage supplémentaire :

- Liste principale « à rafraîchir » si `meta.signalSeq - recs.main.signalSeq >= 3`, ou si l'un des quatre axes de `prefs` diffère de ceux mémorisés par `recs.main`, ou si `profile.fingerprint !== recs.main.profileFingerprint`. Un changement de réglage ne déclenche jamais d'appel : badge seulement.
- Portrait « armé » pour régénération si `ratedCount(now) - profile.ratedCount >= 10`.

### 3.3 Migrations de schéma

- Au chargement et à l'import JSON : lire `meta.schemaVersion`, appliquer la chaîne de fonctions pures `migrations[v]` jusqu'à `SCHEMA_VERSION`, puis valider par Zod avec défauts. Fichier `src/lib/migrate.ts`.
- Migrations existantes : v1→v2 (fils de conversation et cache des réponses, vides), v2→v3 (axes de personnalisation au neutre, sur les préférences comme sur les lots via défauts Zod).
- Ajouter un champ = incrémenter `SCHEMA_VERSION`, écrire une migration courte, ajouter le défaut Zod.
- Un export d'une version future (numéro supérieur à `SCHEMA_VERSION`) est refusé à l'import avec le message « Cet export vient d'une version plus récente de Bookiné. »

### 3.4 Export / import JSON

- Export : un fichier unique `bookine-export-AAAA-MM-JJ.json` de la forme `{ app: "margin", schemaVersion, exportedAt, data: { meta, library, profile, recs, feed, rejects, prefs, cache, threads, chatCache } }`. `app: "margin"` reste l'identifiant interne du format (compatibilité des anciens exports). Les caches sont inclus (ils coûtent peu et restaurent l'instantanéité).
- Import : lecture du fichier, validation, migration, puis **remplacement intégral** des données après une boîte de confirmation qui affiche le contenu entrant (« 42 livres, 12 rejets, portrait du 3 mars. Remplacer tes données actuelles ? »). Pas de fusion.

---

## 4. Écrans, navigation, composants

Navigation par onglets en bas d'écran, mobile-first, `react-router-dom` :

| Route | Écran |
|---|---|
| `/` | Bibliothèque (accueil) : grille de cartes à couverture dominante (2 colonnes sur mobile, 3-4 au-delà), puces de statut et de verdict, recherche dès 20 livres, filtres en pastilles, suppression avec confirmation et annulation, bouton d'ajout, accès à l'import en vrac |
| `/recos` | Recommandations : segment « Aujourd'hui / Fil ». « Aujourd'hui » = liste vivante + bloc contextuel + champ d'envie. « Fil » = vue chronologique des lots archivés. Sous chaque explication : fil de conversation « Lui demander » |
| `/profil` | Profil : portrait, panneau de personnalisation à quatre axes, statistiques, export/import, liste des rejetés avec réhabilitation |
| `/livre/:id` | Fiche livre : détail, verdict éditable (icônes pouce levé / pouce baissé / livre barré), note, lien Open Library, explication IA si disponible en cache |

Chaque écran pose sa balise de titre (« Bibliothèque · Bookiné », etc.) via le hook `usePageTitle`. Un manifeste web (`public/manifest.webmanifest`, icônes générées, `display: standalone`, couleur de thème encre) permet l'installation sur écran d'accueil.

### 4.1 Arborescence

```
src/
  main.tsx                  // imports Fontsource + montage React
  App.tsx                   // Router, TabBar, ErrorBoundary racine, bandeaux globaux
  styles/theme.css          // @import "tailwindcss" + @theme
  lib/
    schema.ts               // types + schémas Zod + SCHEMA_VERSION
    storage.ts              // lecture/écriture par clé, safeSet avec éviction (voir 11)
    migrate.ts              // chaîne de migrations
    fingerprint.ts          // fnv1a 32 bits en hexadécimal
    normalize.ts            // normalisation de titres/auteurs, similarité (Levenshtein normalisé, jetons)
    openLibrary.ts          // recherche, appariement, résolution, URL de couvertures
    claude.ts               // callClaude(action, payload) : timeout, retry ciblé, erreurs typées, verrous
    selectors.ts            // dérivations pures : péremption, statistiques, filtres
  state/
    store.tsx               // contexte React + reducer + persistance par domaine
  components/
    ui/       TabBar, Ornament, Cover, ErrorNotice, OfflineBanner, StorageBanner,
              ConfirmDialog, Spinner
    library/  LibraryScreen, BookCard, Filters, AddBookDialog,
              ImportPaste, ImportReview, ImportRow
    recos/    RecosScreen, RecoCard, ContextualForm, ContextualBlock, FeedView
    book/     BookScreen, VerdictForm, ExplanationBlock
    profile/  ProfileScreen, PortraitBlock, AudacityDial, StatsBlock,
              RejectsList, ExportImport
netlify/functions/claude.mts
netlify.toml
```

### 4.2 Comportements d'écran notables

- **Carte de recommandation** : le clic déplie la carte et déclenche (ou lit en cache) l'explication. Actions : « À lire » (crée un `Book` avec `origin: "recommendation"`, l'item passe `added`) et « Pas pour moi » (rejet, voir 8.4).
- **Ajout manuel** : formulaire titre + auteur, recherche OL immédiate, choix parmi 5 candidats maximum ou « Enregistrer sans correspondance » ; statut, et verdict si « lu ».
- **Fiche livre** : l'explication s'affiche si une entrée de cache existe pour `workKey` (livre venu d'une reco). Le verdict reste éditable à tout moment ; toute édition incrémente `signalSeq`.
- **Fil** : chaque lot archivé affiche sa date, son motif (« Équilibré · portrait du 3 mars » ou « Envie : “un truc court” ») et ses titres avec leur sort (ajouté, rejeté, ignoré).

---

## 5. Contrats de la fonction `/api/claude`

Une seule fonction, des **actions typées**. Les prompts système, le choix des modèles et `max_tokens` vivent côté serveur : la clé ne peut servir qu'aux cinq usages prévus.

Requête : `POST /api/claude` avec `{ "action": string, "payload": object, "retryHint": boolean? }`.
Réponse : `200 { ok: true, data }` ou `{ ok: false, error: { code, message } }` avec `code` parmi `timeout`, `rate_limited`, `auth`, `upstream`, `bad_json`, `bad_request`, `truncated`.

La fonction : valide `action` et la forme du payload ; appelle Anthropic (timeout 11 000 ms, `maxRetries: 0`) ; retire les éventuelles clôtures de code Markdown ; fait `JSON.parse` dans un `try/catch` ; **en cas d'échec, applique une réparation déterministe des caractères de contrôle bruts à l'intérieur des chaînes** (les modèles émettent parfois de vrais sauts de ligne dans une valeur) puis retente le parse ; valide la forme minimale ; assainit la typographie des textes affichés (les tirets cadratins deviennent des virgules) ; renvoie. Si le parse échoue encore : `truncated` quand `stop_reason === "max_tokens"` (réponse coupée), sinon `bad_json`, **sans retenter** (le retry appartient au client, voir 9.1). `retryHint: true` ajoute au prompt une consigne renforcée de JSON strict.

**Réponse en flux (décision ferme, issue du diagnostic du portrait)** : la fonction ouvre sa réponse immédiatement et émet un espace par seconde (préfixe invisible pour `JSON.parse`), puis le JSON final clôt le flux. Une fonction synchrone Netlify meurt vers 10 s ; en flux, elle tient les 11 s du budget SDK. Mesuré en production : le portrait Sonnet 5 prend 9 à 11 s ; avec l'ancien couperet à 8,5 s, il échouait systématiquement en `timeout` (c'était le bug « L'IA n'a pas répondu »).

Mapping des erreurs Anthropic : 401/403 vers `auth` ; 429 vers `rate_limited` ; 5xx et 529 vers `upstream` ; dépassement du timeout vers `timeout`.

Tous les prompts système exigent : un JSON valide sans préambule ni balises Markdown, l'échappement `\n` des retours à la ligne dans les chaînes, le tutoiement, les guillemets français, aucun tiret cadratin, aucun mot de la liste interdite (voir 13.4) dans les textes destinés à l'affichage.

### 5.1 `parse_import` (Haiku, `max_tokens: 1500`)

Entrée : `{ raw: string }` : un paquet d'environ 20 entrées présumées (le client pré-découpe, voir 8.1).
Sortie : `{ items: [{ title: string, author: string | null }] }`.
Consignes du prompt : accepter tout format sale (lignes, virgules, tirets, numérotation, auteur collé au titre) ; corriger l'orthographe évidente des titres ; `author: null` si absent ; ne jamais inventer d'entrée.

### 5.2 `recommend` (Sonnet, `max_tokens: 1200`, `thinking` désactivé)

Entrée :
```json
{
  "profile": "string | null",
  "recentVerdicts": [{ "title": "", "author": "", "verdict": "", "abandonedAt": "?", "note": "?" }],
  "rejections": [{ "title": "", "author": "", "reason": "?" }],
  "ownedTitles": ["string"],
  "audacity": "safe | balanced | bold",
  "density": "easy | demanding (absent si « peu importe »)",
  "pace": "fast | slow (absent si « peu importe »)",
  "length": "short | long (absent si « peu importe »)",
  "context": "string | null",
  "count": 10
}
```
Sortie : `{ recommendations: [{ title: string, author: string, originalTitle: string | null }] }`.

Un axe au neutre n'est **pas envoyé** : on ne pollue pas le contexte avec du vide. Chaque axe présent est traité par le prompt comme une contrainte dure (`short` = moins de 250 pages strictement, `long` = au moins 450 pages, etc.).

Budget de contexte (décision ferme) : le portrait + les 25 derniers verdicts détaillés avec leurs « pourquoi » injectés tels quels + jusqu'à 40 rejets récents avec raisons + la liste complète des titres possédés (titres seuls, format compact, pour exclusion) + le cran d'audace + l'envie éventuelle. Taille bornée quelle que soit la bibliothèque.

Consignes du prompt : `title` = appellation courante pour un lectorat francophone (« L'Étranger », jamais « The Stranger ») ; `originalTitle` = titre original si différent (il sert au matching OL) ; exclure strictement les titres possédés et rejetés ; livres réels et notoires uniquement. Audace : `safe` = valeurs sûres proches des goûts confirmés ; `balanced` = mélange ; `bold` = écarts assumés hors des genres fréquentés, mais reliés à un fil du profil. Avec `context`, l'envie prime sur le reste.

### 5.3 `explain` (Haiku, `max_tokens: 350`, `temperature: 1.0`)

Entrée : `{ book: { title, author }, profile: string | null, fallbackVerdicts: [...] | null, previousExplanations: string[], angle: "kinship" | "contrast" | "text" | "reader" }`.
`fallbackVerdicts` : liste compacte des verdicts, seulement quand aucun portrait n'existe. `previousExplanations` : les trois dernières notes produites (lues du cache côté client), injectées comme contre-exemples avec interdiction d'en réutiliser structure, rythme ou ouverture. `angle` : rotation déterministe côté client (nombre d'entrées du cache modulo 4) parmi rapprochement avec un aimé, contraste avec un abandon, caractéristique du texte, remarque sur le lecteur.
Sortie : `{ explanation: string }` : deux à quatre phrases, dont une très courte, qui citent un ou deux livres notés. Voix de lettré exalté (voir 13.5). Le cran d'audace n'entre pas dans ce prompt (il choisit les livres, il ne change pas la raison d'une affinité).

### 5.4 `profile` (Sonnet, `max_tokens: 800`, `thinking` désactivé)

Entrée : `{ verdicts: [{ title, author, verdict, abandonedAt?, note? }], ratedCount: number }` : les verdicts, plafonnés aux **120** plus récents (200 auparavant : resserré pour tenir le budget de temps de la fonction).
Sortie : `{ profile: string }` : exactement deux paragraphes de 80 à 120 mots chacun, qui citent des titres, nomment des tensions et des évolutions, sans flatterie. Le prompt exige la séparation `\n\n` échappée, jamais un vrai saut de ligne dans la valeur JSON.

### 5.5 `chat` (Haiku, `max_tokens: 250`, `temperature: 1.0`)

Entrée : `{ book: { title, author }, explanation: string | null, profile: string | null, history: [{ role: "user" | "assistant", text: string }], question: string }`.
Le contexte se limite au livre, à sa note de marge, au portrait et à l'historique du fil : **jamais la bibliothèque entière**. La fonction refuse un `history` de plus de 10 messages et une question vide ou de plus de 500 caractères.
Sortie : `{ answer: string }` : deux à quatre phrases, même voix que les explications, réponse à la question et à elle seule, franchise si le modèle ne sait pas.

---

## 6. Côté client : `lib/claude.ts`

- `callClaude(action, payload)` : `fetch` avec `AbortController` à 12 000 ms.
- **Verrou single-flight par action** : un appel `recommend` en cours interdit d'en lancer un second (bouton désactivé, état visible). L'import est séquentiel par construction.
- Erreurs typées remontées au store : `offline`, `timeout`, `rate_limited`, `auth`, `upstream`, `bad_json`, `bad_request`.

---

## 7. Open Library

### 7.1 Points d'accès

- Recherche : `https://openlibrary.org/search.json?title={t}&author={a}&fields=key,title,author_name,cover_i,first_publish_year,edition_count&limit=5`. Sans auteur : `?q={t}`.
- Couvertures : `https://covers.openlibrary.org/b/id/{coverId}-M.jpg` (cartes) et `-L.jpg` (fiche). `onerror` de l'image : espace réservé typographique (bloc crème foncé, filet, initiales du titre en Caslon).
- Lien externe : `https://openlibrary.org{workKey}`, `target="_blank" rel="noopener"`.
- Politesse : 3 recherches en parallèle maximum, 150 ms de pause entre les vagues, timeout de 8 000 ms par appel.

### 7.2 Normalisation (fichier `normalize.ts`)

`norm(s)` : minuscules, décomposition NFD et retrait des diacritiques, retrait de la ponctuation, espaces réduits, article initial retiré (le, la, les, l', un, une, des, du, de, the, a, an).

### 7.3 Algorithme d'appariement (décision ferme : auteur exigé, titre tolérant)

Pour une entrée `{ title, author, originalTitle? }` :

1. Recherche OL sur `originalTitle + author` s'il existe, sinon `title + author` ; repli sur l'autre titre si zéro résultat.
2. Un candidat est **crédible** si :
   - un nom de famille d'un `author_name` du candidat correspond (jeton final normalisé) au nom de famille de l'auteur demandé ; sans auteur demandé, le seuil de titre monte à 0,75 ;
   - et la similarité de titre passe : Levenshtein normalisé >= 0,6 **ou** inclusion de jetons (tous les jetons du plus court dans le plus long), calculée contre `title` **ou** `originalTitle`.
3. Meilleur score retenu ; égalité départagée par `edition_count` décroissant.
4. Aucun candidat crédible : **recommandation écartée en silence** ; **ligne d'import passée en « non identifiée »** (éditable).

Open Library a le dernier mot sur l'existence, le `workKey` et la couverture. L'appellation affichée reste celle fournie par l'IA (ou saisie) ; `olTitle` est conservé en interne.

### 7.4 Pipeline de vérification des recommandations

1. L'IA renvoie 10 propositions.
2. Filtres locaux avant tout appel réseau : doublons internes, titres possédés, liste noire (par titre + auteur normalisés).
3. Résolution OL (3 en parallèle), puis re-filtrage par `workKey` (possédés, liste noire).
4. On garde les **5 premières vérifiées** (liste principale) ou les **3 premières** (contextuelle).
5. Moins de 3 vérifiées (main) ou 2 (contextuelle) : la génération échoue proprement, message « Génération maigre : peu de titres ont passé la vérification. Réessaie. » et l'ancienne liste reste affichée.
6. OL injoignable pendant la vérification : la génération échoue avec message ; on n'affiche jamais du non vérifié.

---

## 8. Cycles de vie fonctionnels

### 8.1 Import en vrac

1. **Collage** (`ImportPaste`) : zone de texte libre. Le client pré-découpe grossièrement (sauts de ligne, points-virgules, virgules hors « Nom, Prénom ») pour compter, et regroupe en paquets d'environ 20 entrées.
2. **Parsing** : appels `parse_import` séquentiels, un par paquet, progression visible (« Paquet 2 sur 3 »). Un paquet en échec se rejoue seul sans perdre les autres.
3. **Enrichissement** : pour chaque item, résolution OL (7.3).
4. **Validation** (`ImportReview`) : une ligne par item, trois états :
   - identifiée : cochée, couverture, titre et auteur affichés ;
   - doublon (déjà en bibliothèque, par `workKey` ou titre + auteur normalisés) : marquée « déjà dans ta bibliothèque », décochée, non recochable ; aucun doublon ne peut être créé ;
   - non identifiée : titre et auteur éditables, bouton « Rechercher à nouveau » (relance OL sur cette ligne), enregistrable telle quelle sans `ol` (espace réservé à la place de la couverture).
5. **Statut du lot** : sélecteur global « À lire » (défaut) / « En cours » / « Lu ». Si « Lu », chaque ligne cochée porte un sélecteur de verdict compact (« Aimé » présélectionné, modifiable) ; le « pourquoi » s'édite plus tard depuis la fiche.
6. **Enregistrement** : les lignes cochées entrent en bibliothèque avec `origin: "import"` ; `signalSeq` s'incrémente une fois par verdict posé.

### 8.2 Recommandations principales

- La liste courante reste affichée en permanence. Un badge « À rafraîchir » apparaît selon les règles de 3.2. **Aucun appel ne part sans clic** sur « Régénérer ».
- Garde-fous : verrou single-flight ; 30 secondes minimum entre deux générations (`meta.lastMainGenAt`) ; un import de 10 livres ne déclenche donc rien d'autre qu'un badge.
- À la régénération réussie : l'ancien lot passe en archive (`margin.feed`, items non traités marqués `archived`), le nouveau devient `recs.main`.
- Une reco ignorée (ni ajoutée ni rejetée) **peut réapparaître** dans une génération future : seuls rejets et possédés sont exclus.

### 8.3 Explication au clic

- Clé de cache : `` `${workKey}|${fingerprint}` `` où `fingerprint` = `profile.fingerprint` si un portrait existe, sinon `"v:" + fnv1a(liste compacte des verdicts triée par titre)`.
- Cache présent : affichage instantané, zéro appel, `lastUsedAt` mis à jour.
- Cache absent : appel `explain`, écriture en cache, affichage. Une explication déjà générée ne se régénère jamais pour la même clé.
- La régénération du portrait change `fingerprint` : les anciennes entrées deviennent naturellement froides et partent par éviction.

### 8.4 Rejet et réhabilitation

- « Pas pour moi » : champ raison optionnel, l'item passe `rejected`, une `Rejection` entre dans `margin.rejects`, le livre disparaît de la liste et n'est plus jamais proposé (liste noire par `workKey` + titre normalisé).
- Réhabilitation (écran Profil) : la `Rejection` est retirée ; le livre redevient proposable, sa raison cesse d'être injectée ; il ne réintègre pas la liste courante ; le fil garde la trace du rejet passé.

### 8.5 Portrait de lecteur

- Bouton « Générer mon portrait » actif dès 6 livres notés.
- Régénération automatique : armée quand `ratedCount - profile.ratedCount >= 10`, déclenchée **à l'ouverture de l'écran Profil** (pastille sur l'onglet le signale), une seule tentative par franchissement (`meta.profileAutoTriedAtCount`) ; en cas d'échec, le bouton manuel reste.
- Après régénération : nouveau `fingerprint`, la liste principale passe « À rafraîchir » (aucune génération automatique de recos en cascade).

### 8.6 Recommandation contextuelle

- Champ libre sur l'écran Recommandations. Génère un lot `contextual` de 3 titres vérifiés, affiché dans un bloc distinct sous la liste principale, avec l'envie en titre.
- Persistant (il survit au rechargement) jusqu'à une nouvelle envie ou sa fermeture ; l'ancien lot part au fil. Rejets et ajouts y fonctionnent comme sur la liste principale.

### 8.7 Suppression d'un livre

- Poubelle sur chaque carte de la bibliothèque (44 px, hors du lien vers la fiche), confirmation par modale sobre (`ConfirmDialog`, jamais `window.confirm`).
- À la confirmation : retrait immédiat et persisté (il survit au rechargement), `signalSeq` +1 si le livre était noté (le goût exprimé change), cascade sur les explications en cache, le fil de conversation et les réponses en cache du `workKey`.
- Annulation : bande discrète en bas d'écran pendant 6 secondes ; « Annuler » réinsère le livre à sa position d'origine sans toucher au signal. Expiration : rien d'autre ne se passe.

### 8.8 Conversation sur une recommandation

- Sous chaque explication dépliée, un bouton « Lui demander » (« Reprendre le fil » si le fil existe) ouvre la discussion sur ce livre précis.
- Trois questions suggérées en pastilles, générées localement (aucun appel) selon le livre et la bibliothèque : « C'est long ? » ; « Pourquoi tu me proposes ça alors que j'ai lâché “X” ? » si un abandon du même auteur existe, sinon « Par où commencer chez {auteur} ? » ou « Meilleur que “Y” ? » ; « Qu'est-ce qui va m'agacer dedans ? ». Plus un champ libre.
- Fil persisté dans `margin.threads`, il survit au rechargement. Plafond de 10 messages, avec message clair au plafond ; la fonction refuse au-delà.
- Chaque réponse part en cache (`margin.cache.chat`, clé `workKey|fnv1a(question normalisée)`) : une question déjà posée sur ce livre ne repart jamais à l'API.
- Verrou single-flight sur l'action `chat`, mêmes gels hors ligne et 429 que le reste.

---

## 9. Gestion des erreurs

### 9.1 Politique de retry (décision ferme : un retry ciblé, puis l'humain)

| Situation | Comportement |
|---|---|
| `bad_json` (JSON malformé après réparation) | **Une seule** re-tentative automatique immédiate avec `retryHint: true`. Nouvel échec : « L'IA a répondu dans un format illisible, deux fois de suite. Réessaie. » |
| `truncated` (réponse coupée par `max_tokens`) | Pas de retry automatique. « L'IA a écrit trop long et sa réponse a été coupée en route. Réessaie. » |
| `timeout` (12 s client ou 11 s fonction) | Pas de retry automatique. « L'IA a dépassé le délai. Une longue bibliothèque peut la ralentir. Réessaie. » |
| `upstream` (5xx, 529, réponse illisible) | Pas de retry automatique. « Le serveur de l'IA ne répond pas correctement. Réessaie dans un instant. » |
| `rate_limited` (429) | « L'IA sature. Souffle une minute, elle aussi. » **Boutons IA gelés 60 secondes** avec compte à rebours visible |
| `auth` (401, 403) | « La clé API ne répond plus. Vérifie la configuration côté Netlify. » Sans bouton réessayer |
| `not_enough_rated` (portrait demandé sous le seuil) | « Pas de portrait sans matière : note au moins 6 livres d'abord. » Sans bouton réessayer |
| `offline` | Voir section 10 |

Chaque cas a son message : jamais deux causes distinctes sous un même message flou. Jamais plus d'un retry automatique par action utilisateur, quel que soit le chemin.

### 9.2 Affichage

- `ErrorNotice` : encart inline dans la zone concernée (filet garance, fond crème, message + bouton éventuel). Pas de toast flottant.
- `ErrorBoundary` React à la racine : en dernier recours, page de repli typographiée (« Quelque chose s'est cassé. Tes données sont intactes. Recharge la page. ») avec bouton d'export de secours. Aucune erreur non capturée ne produit d'écran blanc.
- Zéro erreur console en fonctionnement nominal (critère de done).

---

## 10. Hors ligne

- Détection : `navigator.onLine` + événements `online`/`offline` + tout échec réseau de `fetch` bascule l'état jusqu'au succès suivant.
- Hors ligne : tout le local fonctionne (bibliothèque, verdicts, filtres, fil, statistiques, explications déjà en cache, export). Les boutons IA et l'enrichissement OL passent en désactivé avec mention « hors ligne » ; bandeau fin en haut d'écran.
- **Aucune file d'attente** : au retour du réseau, les boutons se réactivent, c'est l'utilisateur qui reclique. Zéro appel surprise.

---

## 11. localStorage plein

Prévention : plafonds de 3.1 (cache 200 entrées, fil 300 items), rotation à l'écriture.

Guérison, dans `storage.safeSet(key, value)` :

1. `try` d'écriture ; sur `QuotaExceededError` :
2. purge de la moitié la plus ancienne du cache d'explications (par `lastUsedAt`), nouvelle tentative ;
3. purge des lots du fil au-delà des 20 plus récents, nouvelle tentative ;
4. échec persistant : bandeau permanent « Ton navigateur est plein. Exporte ta bibliothèque, c'est le moment. », l'écriture échouée est signalée à l'appelant.

Bibliothèque, profil, rejets, préférences et méta ne sont **jamais** purgés automatiquement.

---

## 12. Statistiques (écran Profil)

Compteurs composés typographiquement (grands chiffres Caslon, filets fins), zéro graphique, zéro allure de tableau de bord :

- total par statut (lus / en cours / à lire) ;
- répartition des verdicts (aimés / pas aimés / abandonnés) ;
- taux d'abandon en pourcentage ;
- livres notés cette année.

---

## 13. Direction visuelle : néo-victorien lettré, incarné

Une bibliothèque de 1890 numérisée avec goût, servie comme une app de 2026. Sobre, dense, chaleureux, avec de la matière : des cartes qui existent physiquement, des états qui répondent. Si le rendu ressemble à un template SaaS avec une police fantaisie, c'est raté ; s'il ressemble à un document plat, c'est raté aussi.

### 13.1 Jetons `@theme` (dans `styles/theme.css`)

```css
@import "tailwindcss";

@theme {
  --font-serif: "Libre Caslon Text", Georgia, serif;
  --font-sans: "Source Sans 3", system-ui, sans-serif;

  --color-paper: #F5EFDF;        /* fond crème général */
  --color-paper-raised: #FAF5E9; /* surface des cartes : un cran plus clair que le fond */
  --color-paper-deep: #EDE3CA;   /* encadrés, espaces réservés, squelettes */
  --color-ink: #1C3A5E;          /* encre bleu de Prusse : texte principal, filets appuyés */
  --color-ink-soft: #44607F;     /* texte secondaire */
  --color-ink-faint: #A5B0C0;    /* filets fins, bordures discrètes */
  --color-gold: #C9971B;         /* jaune moutarde : surlignage ponctuel, jamais du texte seul */
  --color-gold-pale: #F2E5BE;    /* fond de surlignage, survols */
  --color-madder: #8C3B2E;       /* garance : erreurs, abandons */

  /* Ombres chaudes, teintées terre d'ombre : jamais de gris qui salit le crème. */
  --shadow-card: 0 1px 2px rgb(74 52 14 / 0.10), 0 2px 8px rgb(74 52 14 / 0.08);
  --shadow-card-hover: 0 2px 4px rgb(74 52 14 / 0.12), 0 8px 20px rgb(74 52 14 / 0.10);

  /* Rayons modérés : ni angles vifs, ni pastilles (hors vraies pastilles). */
  --radius-card: 6px;
  --radius-chip: 4px;

  /* Mouvement : courbe naturelle, 150 à 250 ms, jamais au-delà de 300. */
  --ease-natural: cubic-bezier(0.2, 0, 0, 1);
  --duration-fast: 150ms;
  --duration-base: 200ms;
}
```

Contrastes vérifiés par calcul (WCAG) : minimum de la palette 5.10:1 (`ink-soft` sur `paper-deep`), tout le reste au-dessus ; `gold` est décoratif (soulignements, pastilles, fonds), jamais une couleur de texte sur crème ; `madder` sur `paper` (6.58:1) convient au texte d'erreur.

### 13.1 bis Profondeur, densité, mouvement

- **Cartes** : classe `.card` (surface `paper-raised`, filet fin, rayon `--radius-card`, ombre `--shadow-card`) ; `.card-interactive` ajoute le survol (ombre haute) et la pression (retombée + translation d'un pixel). Deux niveaux d'élévation, pas davantage.
- **Bibliothèque en grille** : 2 colonnes sur mobile, 3 à 4 au-delà. La couverture domine (`aspect-ratio` 2/3 réservé, zéro saut de mise en page). Puces `.chip` de statut (à lire / en cours / lu) et de verdict (avec icône) directement sur la carte.
- **Micro-interactions** : tout bouton a un retour de pression (`translateY(1px)`), toute transition suit `--ease-natural` entre 150 et 250 ms. `@media (prefers-reduced-motion: reduce)` neutralise animations et transitions.
- **Squelettes** : composants `Skeleton` (lignes, carte de reco, portrait, explication) à la forme du contenu attendu, pulsation douce. Jamais un texte « chargement en cours ». Le `Spinner` ne survit que pour les progressions d'import.
- **États vides** : chaque écran vide dit quoi faire et porte le bouton qui le fait, plus un ornement discret.
- **Barre d'onglets** : icônes lucide au-dessus des libellés, état actif franc (fond `gold-pale` + filet `gold`), pastille de portrait armé conservée.
- **Interdits** : transparence dépolie, dégradés, mode sombre (pour l'instant), animations qui retardent l'action, ombres grises.

### 13.2 Typographie

- **Caslon** (sérif) : la lettre des imprimeurs anglais du XIXᵉ, dessinée pour le livre. Titres d'écrans, titres d'œuvres (en italique), texte long généré par l'IA (portrait, explications), grands chiffres des statistiques.
- **Source Sans 3** : interface (boutons, libellés, champs, métadonnées, onglets). Neutre, très lisible, jamais vedette.
- Texte long : mesure de ligne 65 caractères maximum (`max-width` type prose), interlignage généreux, hiérarchie nette (tailles, petites capitales espacées pour les surtitres).

### 13.3 Vocabulaire graphique

- **Ornements SVG dessinés, inline, `stroke: currentColor`** : filets simples et doubles, arcs de tête d'écran, fleurons de séparation, culs-de-lampe. Aucune image de gravure raster. Composant `Ornament` à variantes.
- Rayons modérés (`--radius-card`, `--radius-chip`) et ombres chaudes à deux niveaux : la règle « angles droits, aucune ombre » de la première version est levée depuis la refonte. Aucun dégradé. Aucun gris neutre de template.
- Boutons : rectangulaires au rayon discret, filet 1 px encre, fond papier (ou encre inversée pour l'action principale), Source Sans 600, légèrement espacés ; survol fond `gold-pale` ; pression `translateY(1px)` ; focus visible (liseré 2 px `gold` décalé). Cibles tactiles 44 px minimum.
- Espaces réservés de couverture : bloc `paper-deep`, filet, initiales du titre en Caslon, petit fleuron.
- Sémantique et accessibilité : balises `nav`, `main`, `section`, `article` ; navigation clavier complète ; états focus/aria sur onglets, dialogues et cartes dépliables.

### 13.4 Microcopy

Règles (reprises dans `CLAUDE.md`, appliquées aussi aux prompts pour les textes IA affichés) : tutoiement systématique ; aucun participe présent comme verbe ni gérondif ; aucun anglicisme à la mode ; aucun mot stéréotypé de l'IA (« allier », « sublimer », « élégant », « style », « plonger », « univers », « incontournable », « pépite ») ; guillemets français « » uniquement ; aucun tiret cadratin ; aucune formule d'ouverture récurrente dans les textes IA (« Ce livre te plaira parce que » interdit) ; le nom d'aucune personnalité réelle comme modèle de voix ; ton direct, chaleureux, franc ; humour noir permis.

### 13.5 Voix des explications et de la conversation : le lettré exalté

La voix qui parle des livres est celle d'un passionné pour qui chaque livre est une affaire personnelle et urgente. Directives concrètes, encodées dans les prompts `explain` et `chat` (constante `VOICE_RULES`) :

- Enthousiasme franc, emphase assumée. Un livre n'est jamais « intéressant » : c'est une claque, une déception, une dette.
- Le registre monte et descend brutalement : une envolée lyrique, puis une remarque triviale qui la dégonfle.
- La digression érudite est permise si elle retombe sur ses pattes. Une référence littéraire lâchée en passant, jamais expliquée.
- L'autodérision équilibre l'érudition : celui qui parle sait qu'il en fait trop, et le dit parfois.
- Tutoiement direct, parfois l'apostrophe. Il s'adresse à quelqu'un, pas à une audience.
- Des phrases de longueur très inégale : une longue, sinueuse, qui accumule les propositions. Puis trois mots.
- Franchise sur les défauts : si le livre est exigeant, difficile ou raté par endroits, il le dit.
- La voix n'imite aucune personne réelle et n'en cite aucune comme modèle. Les auteurs et titres, eux, se citent librement.

Anti-répétition structurel (pas un vœu, un mécanisme) : les trois dernières explications partent dans chaque payload `explain` comme contre-exemples, et l'angle d'attaque tourne à chaque note (rapprochement avec un aimé, contraste avec un abandon, le texte lui-même, le lecteur).

Exemples de référence :

- Bibliothèque vide : « Ta bibliothèque est vide. Ajoute un livre ou colle ta liste, on ne juge pas le retard. »
- Erreur IA : « L'IA n'a pas répondu. Ce n'est pas toi, c'est elle. Réessaie. »
- 429 : « L'IA sature. Souffle une minute, elle aussi. »
- Hors ligne : « Hors ligne. Tes livres restent là, l'IA reviendra avec le réseau. »
- Rejet : « Pas pour moi » ; raison : « Dis-lui pourquoi, elle apprendra. »
- Audace : « Valeur sûre », « Équilibré », « Sors-moi de ma zone ».

---

## 14. Definition of done

1. `npm run build` passe sans aucune erreur ni avertissement TypeScript.
2. Un livre ajouté manuellement apparaît dans la bibliothèque et survit à un rechargement.
3. Une liste sale de dix titres collée : au moins huit identifiés, les autres corrigeables avant enregistrement.
4. Avec six livres notés, « Générer mon portrait » produit deux paragraphes cohérents qui citent les livres. Sous six, le message le dit clairement.
5. Chaque recommandation affichée a un `workKey` Open Library valide et une couverture ou un espace réservé propre. Aucun titre inventé ne franchit l'écran.
6. Clic sur une recommandation : explication en moins de cinq secondes ; second clic : instantané depuis le cache, zéro appel réseau. Trois explications successives ne partagent ni ouverture ni structure.
7. Un livre rejeté disparaît et ne réapparaît dans aucune génération suivante.
8. Un livre se supprime avec confirmation, l'annulation fonctionne pendant six secondes, la suppression survit au rechargement.
9. Les quatre axes de personnalisation modifient visiblement les recommandations ; un axe au neutre n'apparaît pas dans le payload ; tout changement pose le badge « À rafraîchir » sans déclencher d'appel.
10. Le fil de conversation répond, persiste au rechargement, sert du cache pour une question déjà posée, et affiche son plafond à dix messages.
11. L'export produit un JSON valide ; le réimport dans un navigateur vierge restaure tout, fils de conversation compris.
12. API en erreur, JSON malformé ou réponse tronquée : message spécifique au cas, app utilisable, jamais d'écran blanc.
13. Responsive vérifié à 375 px (bibliothèque en deux colonnes sans débordement), 768 px et 1440 px ; cibles tactiles 44 px minimum.
14. Le manifeste web est servi, l'app s'installe sur écran d'accueil sous le nom Bookiné.
15. Aucune erreur dans la console du navigateur.

Vérification obligatoire en fin de construction : lancer `npm run build`, corriger, puis tester chaque point ci-dessus et en montrer la preuve (sortie de commande, extrait de réponse API, capture d'écran). La tâche n'est pas finie tant que tout ne passe pas.
