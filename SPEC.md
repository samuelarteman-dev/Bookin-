# SPEC : Margin

Spécification complète issue de l'interview du 19 juillet 2026. Ce document est la référence unique de la session de construction. Toute décision ci-dessous a été tranchée avec le propriétaire du projet ; ne les rediscute pas, applique-les.

---

## 1. Vue d'ensemble

Margin est une app web personnelle de recommandation et de suivi de lecture. L'utilisateur enregistre ses livres avec un verdict, l'IA analyse ses goûts et propose des lectures vérifiées contre Open Library. Usage solo, aucun compte, aucune base de données : tout vit dans le localStorage du navigateur.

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
| SDK serveur | `@anthropic-ai/sdk` dans la fonction, avec `maxRetries: 0` (la politique de retry nous appartient) et timeout par requête à 8 500 ms |
| Open Library | Appels directs depuis le navigateur, sans clé |

### 2.1 Modèles Claude (vérifiés le 19/07/2026 sur la documentation Anthropic)

| Usage | Modèle | Notes |
|---|---|---|
| Explications (« pourquoi ce livre ») | `claude-haiku-4-5` | Alias stable de `claude-haiku-4-5-20251001`. 1 $/5 $ par MTok |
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
export const SCHEMA_VERSION = 1;

export type BookStatus = "to_read" | "reading" | "finished";
export type Verdict = "loved" | "disliked" | "abandoned";
export type Audacity = "safe" | "balanced" | "bold";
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

export interface Prefs {
  audacity: Audacity;         // défaut : "balanced"
}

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

Chaque clé est lue et validée indépendamment par Zod (valeurs par défaut sur les champs manquants). Une clé corrompue est réinitialisée à sa valeur par défaut avec un avertissement console, sans toucher aux autres.

### 3.2 Le compteur de signaux (`signalSeq`)

`meta.signalSeq` s'incrémente à chaque événement qui change le goût exprimé : verdict posé, verdict modifié, note « pourquoi » modifiée, page d'abandon modifiée. Il ne bouge pas sur un simple changement de statut, un rejet ou une réhabilitation.

Il sert à dériver la péremption sans aucun stockage supplémentaire :

- Liste principale « à rafraîchir » si `meta.signalSeq - recs.main.signalSeq >= 3`, ou si `prefs.audacity !== recs.main.audacity`, ou si `profile.fingerprint !== recs.main.profileFingerprint`.
- Portrait « armé » pour régénération si `ratedCount(now) - profile.ratedCount >= 10`.

### 3.3 Migrations de schéma

- Au chargement et à l'import JSON : lire `meta.schemaVersion`, appliquer la chaîne de fonctions pures `migrations[v]` (v1 vers v2, v2 vers v3, etc.) jusqu'à `SCHEMA_VERSION`, puis valider par Zod avec défauts. Fichier `src/lib/migrate.ts`.
- Ajouter un champ = incrémenter `SCHEMA_VERSION`, écrire une migration courte, ajouter le défaut Zod.
- Un export d'une version future (numéro supérieur à `SCHEMA_VERSION`) est refusé à l'import avec le message « Cet export vient d'une version plus récente de Margin. »

### 3.4 Export / import JSON

- Export : un fichier unique `margin-export-AAAA-MM-JJ.json` de la forme `{ app: "margin", schemaVersion, exportedAt, data: { meta, library, profile, recs, feed, rejects, prefs, cache } }`. Le cache d'explications est inclus (il coûte peu et restaure l'instantanéité).
- Import : lecture du fichier, validation, migration, puis **remplacement intégral** des données après une boîte de confirmation qui affiche le contenu entrant (« 42 livres, 12 rejets, portrait du 3 mars. Remplacer tes données actuelles ? »). Pas de fusion.

---

## 4. Écrans, navigation, composants

Navigation par onglets en bas d'écran, mobile-first, `react-router-dom` :

| Route | Écran |
|---|---|
| `/` | Bibliothèque (accueil) : livres filtrables par statut et par verdict, bouton d'ajout, accès à l'import en vrac |
| `/recos` | Recommandations : segment « Aujourd'hui / Fil ». « Aujourd'hui » = liste vivante + bloc contextuel + champ d'envie. « Fil » = vue chronologique des lots archivés |
| `/profil` | Profil : portrait, curseur d'audace, statistiques, export/import, liste des rejetés avec réhabilitation |
| `/livre/:id` | Fiche livre : détail, verdict éditable, note, lien Open Library, explication IA si disponible en cache |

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

Une seule fonction, des **actions typées**. Les prompts système, le choix des modèles et `max_tokens` vivent côté serveur : la clé ne peut servir qu'aux quatre usages prévus.

Requête : `POST /api/claude` avec `{ "action": string, "payload": object, "retryHint": boolean? }`.
Réponse : `200 { ok: true, data }` ou `{ ok: false, error: { code, message } }` avec `code` parmi `timeout`, `rate_limited`, `auth`, `upstream`, `bad_json`, `bad_request`.

La fonction : valide `action` et la forme du payload ; construit le prompt ; appelle Anthropic (timeout 8 500 ms, `maxRetries: 0`) ; retire les éventuelles clôtures de code Markdown ; fait `JSON.parse` dans un `try/catch` ; valide la forme minimale ; renvoie. En cas de JSON invalide elle répond `bad_json` **sans retenter** (le retry appartient au client, voir 9.1). `retryHint: true` ajoute au prompt une consigne renforcée de JSON strict.

Mapping des erreurs Anthropic : 401/403 vers `auth` ; 429 vers `rate_limited` ; 5xx et 529 vers `upstream` ; dépassement du timeout vers `timeout`.

Tous les prompts système exigent : un JSON valide sans préambule ni balises Markdown, le tutoiement, les guillemets français, aucun tiret cadratin, aucun mot de la liste interdite (voir 13.4) dans les textes destinés à l'affichage.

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
  "context": "string | null",
  "count": 10
}
```
Sortie : `{ recommendations: [{ title: string, author: string, originalTitle: string | null }] }`.

Budget de contexte (décision ferme) : le portrait + les 25 derniers verdicts détaillés avec leurs « pourquoi » injectés tels quels + jusqu'à 40 rejets récents avec raisons + la liste complète des titres possédés (titres seuls, format compact, pour exclusion) + le cran d'audace + l'envie éventuelle. Taille bornée quelle que soit la bibliothèque.

Consignes du prompt : `title` = appellation courante pour un lectorat francophone (« L'Étranger », jamais « The Stranger ») ; `originalTitle` = titre original si différent (il sert au matching OL) ; exclure strictement les titres possédés et rejetés ; livres réels et notoires uniquement. Audace : `safe` = valeurs sûres proches des goûts confirmés ; `balanced` = mélange ; `bold` = écarts assumés hors des genres fréquentés, mais reliés à un fil du profil. Avec `context`, l'envie prime sur le reste.

### 5.3 `explain` (Haiku, `max_tokens: 250`)

Entrée : `{ book: { title, author }, profile: string | null, fallbackVerdicts: [...] | null }` (`fallbackVerdicts` : liste compacte des verdicts, seulement quand aucun portrait n'existe).
Sortie : `{ explanation: string }` : deux ou trois phrases qui citent explicitement un ou deux livres notés. Le cran d'audace n'entre pas dans ce prompt (il choisit les livres, il ne change pas la raison d'une affinité).

### 5.4 `profile` (Sonnet, `max_tokens: 800`, `thinking` désactivé)

Entrée : `{ verdicts: [{ title, author, verdict, abandonedAt?, note? }], ratedCount: number }` : tous les verdicts, plafonnés aux 200 plus récents.
Sortie : `{ profile: string }` : exactement deux paragraphes, qui citent des titres, nomment des tensions et des évolutions, sans flatterie.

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

---

## 9. Gestion des erreurs

### 9.1 Politique de retry (décision ferme : un retry ciblé, puis l'humain)

| Situation | Comportement |
|---|---|
| `bad_json` (JSON malformé ou réponse vide) | **Une seule** re-tentative automatique immédiate avec `retryHint: true`. Nouvel échec : encart d'erreur + bouton « Réessayer » |
| `timeout` (12 s client ou 8,5 s fonction) | Pas de retry automatique. Encart + « Réessayer » |
| `upstream` (5xx, 529) | Pas de retry automatique. Encart + « Réessayer » |
| `rate_limited` (429) | Message dédié, **boutons IA gelés 60 secondes** avec compte à rebours visible |
| `auth` (401, 403) | « La clé API ne répond plus. Vérifie la configuration côté Netlify. » Sans bouton réessayer |
| `offline` | Voir section 10 |

Jamais plus d'un retry automatique par action utilisateur, quel que soit le chemin.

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

## 13. Direction visuelle : néo-victorien lettré

Une bibliothèque de 1890 numérisée avec goût. Sobre, dense, chaleureux. Si le rendu ressemble à un template SaaS avec une police fantaisie, c'est raté.

### 13.1 Jetons `@theme` (dans `styles/theme.css`)

```css
@import "tailwindcss";

@theme {
  --font-serif: "Libre Caslon Text", Georgia, serif;
  --font-sans: "Source Sans 3", system-ui, sans-serif;

  --color-paper: #F5EFDF;      /* fond crème général */
  --color-paper-deep: #EDE3CA; /* cartes, encadrés, espaces réservés */
  --color-ink: #1C3A5E;        /* encre bleu de Prusse : texte principal, filets appuyés */
  --color-ink-soft: #44607F;   /* texte secondaire */
  --color-ink-faint: #A5B0C0;  /* filets fins, bordures discrètes */
  --color-gold: #C9971B;       /* jaune moutarde : surlignage ponctuel, jamais du texte seul */
  --color-gold-pale: #F2E5BE;  /* fond de surlignage, survols */
  --color-madder: #8C3B2E;     /* garance : erreurs, abandons */
}
```

Contrastes : `ink` sur `paper` dépasse largement 4.5:1 ; `ink-soft` sur `paper` à vérifier >= 4.5:1 pour tout texte courant (sinon réserver aux libellés larges) ; `gold` est décoratif (soulignements, pastilles, fonds), jamais une couleur de texte sur crème ; `madder` sur `paper` convient au texte d'erreur.

### 13.2 Typographie

- **Caslon** (sérif) : la lettre des imprimeurs anglais du XIXᵉ, dessinée pour le livre. Titres d'écrans, titres d'œuvres (en italique), texte long généré par l'IA (portrait, explications), grands chiffres des statistiques.
- **Source Sans 3** : interface (boutons, libellés, champs, métadonnées, onglets). Neutre, très lisible, jamais vedette.
- Texte long : mesure de ligne 65 caractères maximum (`max-width` type prose), interlignage généreux, hiérarchie nette (tailles, petites capitales espacées pour les surtitres).

### 13.3 Vocabulaire graphique

- **Ornements SVG dessinés, inline, `stroke: currentColor`** : filets simples et doubles, arcs de tête d'écran, fleurons de séparation, culs-de-lampe. Aucune image de gravure raster. Composant `Ornament` à variantes.
- Angles droits partout : aucun coin arrondi. Aucune ombre portée. Aucun dégradé. Aucun gris neutre de template.
- Boutons : rectangulaires, filet 1 px encre, fond papier (ou encre inversée pour l'action principale), Source Sans 600, légèrement espacés ; survol fond `gold-pale` ; focus visible (liseré 2 px `gold` décalé). Cibles tactiles 44 px minimum.
- Espaces réservés de couverture : bloc `paper-deep`, filet, initiales du titre en Caslon, petit fleuron.
- Sémantique et accessibilité : balises `nav`, `main`, `section`, `article` ; navigation clavier complète ; états focus/aria sur onglets, dialogues et cartes dépliables.

### 13.4 Microcopy

Règles (reprises dans `CLAUDE.md`, appliquées aussi aux prompts pour les textes IA affichés) : tutoiement systématique ; aucun participe présent comme verbe ni gérondif ; aucun anglicisme à la mode ; aucun mot stéréotypé de l'IA (« allier », « sublimer », « élégant », « style ») ; guillemets français « » uniquement ; aucun tiret cadratin ; ton direct, chaleureux, franc ; humour noir permis.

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
4. Avec six livres notés, « Générer mon portrait » produit deux paragraphes cohérents qui citent les livres.
5. Chaque recommandation affichée a un `workKey` Open Library valide et une couverture ou un espace réservé propre. Aucun titre inventé ne franchit l'écran.
6. Clic sur une recommandation : explication en moins de cinq secondes ; second clic : instantané depuis le cache, zéro appel réseau.
7. Un livre rejeté disparaît et ne réapparaît dans aucune génération suivante.
8. Le changement du curseur d'audace change visiblement la nature des recommandations suivantes.
9. L'export produit un JSON valide ; le réimport dans un navigateur vierge restaure tout.
10. API en erreur ou JSON malformé : message clair, app utilisable, jamais d'écran blanc.
11. Responsive vérifié à 375 px, 768 px et 1440 px ; cibles tactiles 44 px minimum.
12. Aucune erreur dans la console du navigateur.

Vérification obligatoire en fin de construction : lancer `npm run build`, corriger, puis tester chaque point ci-dessus et en montrer la preuve (sortie de commande, extrait de réponse API, capture d'écran). La tâche n'est pas finie tant que tout ne passe pas.
