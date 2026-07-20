import { z } from "zod";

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

export type RecoStatus = "active" | "archived" | "rejected" | "added";

export interface Recommendation {
  id: string;                 // uuid interne
  title: string;              // appellation IA affichée
  author: string;
  ol: OpenLibraryRef;         // obligatoire : une reco non vérifiée n'est jamais persistée
  status: RecoStatus;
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

/** Personnalisation à quatre axes. « any » : l'axe ne pèse pas sur le prompt. */
export interface Prefs {
  audacity: Audacity;         // défaut : "balanced"
  density: Density;           // défaut : "any"
  pace: Pace;                 // défaut : "any"
  length: Length;             // défaut : "any"
}

export interface Meta {
  schemaVersion: number;
  signalSeq: number;              // compteur monotone, voir SPEC §3.2
  lastMainGenAt: string | null;   // anti-rafale : délai minimal entre deux générations
  profileAutoTriedAtCount: number | null; // dernier ratedCount où la régénération auto a été tentée
}

export interface RecsState {
  main: RecoBatch | null;
  contextual: RecoBatch | null;
}

export interface ExplanationEntry {
  text: string;
  lastUsedAt: string;
}

export type ExplanationCache = Record<string, ExplanationEntry>;

/* Fil de conversation par recommandation (clé : workKey). */

export type ChatRole = "user" | "assistant";

export interface ChatMessage {
  role: ChatRole;
  text: string;
  at: string; // ISO 8601
}

export interface ChatThread {
  messages: ChatMessage[];
}

export type ThreadsState = Record<string, ChatThread>;

/** Plafond de messages par fil : au-delà, l'essentiel est dit. */
export const THREAD_MAX_MESSAGES = 10;

/* ------------------------------------------------------------------ */
/* Schémas Zod : chaque clé localStorage se valide indépendamment.     */
/* Les défauts couvrent les champs manquants d'anciennes versions.     */
/* ------------------------------------------------------------------ */

const bookStatusSchema = z.enum(["to_read", "reading", "finished"]);
const verdictSchema = z.enum(["loved", "disliked", "abandoned"]);
const audacitySchema = z.enum(["safe", "balanced", "bold"]);
const densitySchema = z.enum(["easy", "any", "demanding"]);
const paceSchema = z.enum(["fast", "any", "slow"]);
const lengthSchema = z.enum(["short", "any", "long"]);
const originSchema = z.enum(["manual", "import", "recommendation"]);
const recoStatusSchema = z.enum(["active", "archived", "rejected", "added"]);

export const olRefSchema: z.ZodType<OpenLibraryRef, z.ZodTypeDef, unknown> = z.object({
  workKey: z.string().min(1),
  coverId: z.number().nullable().default(null),
  olTitle: z.string().default(""),
});

export const bookSchema: z.ZodType<Book, z.ZodTypeDef, unknown> = z.object({
  id: z.string().min(1),
  title: z.string(),
  author: z.string().default(""),
  status: bookStatusSchema.default("to_read"),
  verdict: verdictSchema.nullable().default(null),
  verdictNote: z.string().nullable().default(null),
  abandonedAt: z.string().nullable().default(null),
  addedAt: z.string().default(""),
  finishedAt: z.string().nullable().default(null),
  ol: olRefSchema.nullable().default(null),
  origin: originSchema.default("manual"),
});

export const librarySchema: z.ZodType<Book[], z.ZodTypeDef, unknown> = z.array(bookSchema);

export const profileSchema: z.ZodType<ReaderProfile | null, z.ZodTypeDef, unknown> = z
  .object({
    text: z.string(),
    generatedAt: z.string(),
    ratedCount: z.number().int().nonnegative().default(0),
    signalSeq: z.number().int().nonnegative().default(0),
    fingerprint: z.string(),
  })
  .nullable();

export const recommendationSchema: z.ZodType<Recommendation, z.ZodTypeDef, unknown> = z.object({
  id: z.string().min(1),
  title: z.string(),
  author: z.string().default(""),
  ol: olRefSchema,
  status: recoStatusSchema.default("active"),
});

export const recoBatchSchema: z.ZodType<RecoBatch, z.ZodTypeDef, unknown> = z.object({
  id: z.string().min(1),
  kind: z.enum(["main", "contextual"]),
  generatedAt: z.string(),
  audacity: audacitySchema.default("balanced"),
  density: densitySchema.default("any"),
  pace: paceSchema.default("any"),
  length: lengthSchema.default("any"),
  context: z.string().nullable().default(null),
  profileFingerprint: z.string().nullable().default(null),
  signalSeq: z.number().int().nonnegative().default(0),
  items: z.array(recommendationSchema).default([]),
});

export const recsSchema: z.ZodType<RecsState, z.ZodTypeDef, unknown> = z.object({
  main: recoBatchSchema.nullable().default(null),
  contextual: recoBatchSchema.nullable().default(null),
});

export const feedSchema: z.ZodType<RecoBatch[], z.ZodTypeDef, unknown> = z.array(recoBatchSchema);

export const rejectionSchema: z.ZodType<Rejection, z.ZodTypeDef, unknown> = z.object({
  workKey: z.string().min(1),
  title: z.string(),
  author: z.string().default(""),
  reason: z.string().nullable().default(null),
  rejectedAt: z.string().default(""),
});

export const rejectsSchema: z.ZodType<Rejection[], z.ZodTypeDef, unknown> = z.array(rejectionSchema);

export const prefsSchema: z.ZodType<Prefs, z.ZodTypeDef, unknown> = z.object({
  audacity: audacitySchema.default("balanced"),
  density: densitySchema.default("any"),
  pace: paceSchema.default("any"),
  length: lengthSchema.default("any"),
});

export const metaSchema: z.ZodType<Meta, z.ZodTypeDef, unknown> = z.object({
  schemaVersion: z.number().int().positive().default(SCHEMA_VERSION),
  signalSeq: z.number().int().nonnegative().default(0),
  lastMainGenAt: z.string().nullable().default(null),
  profileAutoTriedAtCount: z.number().int().nullable().default(null),
});

export const cacheSchema: z.ZodType<ExplanationCache, z.ZodTypeDef, unknown> = z.record(
  z.string(),
  z.object({ text: z.string(), lastUsedAt: z.string().default("") }),
);

const chatMessageSchema: z.ZodType<ChatMessage, z.ZodTypeDef, unknown> = z.object({
  role: z.enum(["user", "assistant"]),
  text: z.string(),
  at: z.string().default(""),
});

export const threadsSchema: z.ZodType<ThreadsState, z.ZodTypeDef, unknown> = z.record(
  z.string(),
  z.object({ messages: z.array(chatMessageSchema).default([]) }),
);

/* Valeurs par défaut de chaque domaine. */

export const defaultMeta = (): Meta => ({
  schemaVersion: SCHEMA_VERSION,
  signalSeq: 0,
  lastMainGenAt: null,
  profileAutoTriedAtCount: null,
});

export const defaultRecs = (): RecsState => ({ main: null, contextual: null });

export const defaultPrefs = (): Prefs => ({
  audacity: "balanced",
  density: "any",
  pace: "any",
  length: "any",
});

/* Export / import JSON (SPEC §3.4). */

export interface ExportData {
  meta: Meta;
  library: Book[];
  profile: ReaderProfile | null;
  recs: RecsState;
  feed: RecoBatch[];
  rejects: Rejection[];
  prefs: Prefs;
  cache: ExplanationCache;
  threads: ThreadsState;
  chatCache: ExplanationCache;
}

export interface ExportFile {
  app: "margin";
  schemaVersion: number;
  exportedAt: string;
  data: ExportData;
}

export const exportEnvelopeSchema = z.object({
  app: z.literal("margin"),
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string().default(""),
  data: z.unknown(),
});

export const exportDataSchema: z.ZodType<ExportData, z.ZodTypeDef, unknown> = z.object({
  meta: metaSchema.default({}),
  library: librarySchema.default([]),
  profile: profileSchema.default(null),
  recs: recsSchema.default({}),
  feed: feedSchema.default([]),
  rejects: rejectsSchema.default([]),
  prefs: prefsSchema.default({}),
  cache: cacheSchema.default({}),
  threads: threadsSchema.default({}),
  chatCache: cacheSchema.default({}),
});
