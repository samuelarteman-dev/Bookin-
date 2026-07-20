/**
 * Store de Bookiné : contexte React + reducer + persistance par domaine.
 * Toute écriture passe par storage.safeSet ; chaque domaine se lit et se
 * valide indépendamment ; les actions IA portent verrous, retry ciblé,
 * gel 60 s sur 429 et bascule hors ligne.
 */

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Book,
  BookStatus,
  ChatMessage,
  ExplanationCache,
  ExportData,
  ExportFile,
  Meta,
  OpenLibraryRef,
  Prefs,
  ReaderProfile,
  RecoBatch,
  Recommendation,
  RecoStatus,
  RecsState,
  Rejection,
  ThreadsState,
  Verdict,
} from "../lib/schema";
import {
  cacheSchema,
  defaultMeta,
  defaultPrefs,
  defaultRecs,
  exportDataSchema,
  exportEnvelopeSchema,
  feedSchema,
  librarySchema,
  metaSchema,
  prefsSchema,
  profileSchema,
  recsSchema,
  rejectsSchema,
  SCHEMA_VERSION,
  THREAD_MAX_MESSAGES,
  threadsSchema,
} from "../lib/schema";
import {
  capCache,
  capFeed,
  capThreads,
  KEYS,
  readKey,
  safeSet,
  setEvictionListener,
  setStorageFullListener,
} from "../lib/storage";
import { FutureVersionError, migrate } from "../lib/migrate";
import { fnv1a } from "../lib/fingerprint";
import { norm, titleAuthorKey } from "../lib/normalize";
import {
  callClaude,
  ClaudeError,
  type ChatResult,
  type ClaudeAction,
  type ClaudeErrorCode,
  type ExplainResult,
  type ParseImportResult,
  type ProfileResult,
  type RecommendResult,
} from "../lib/claude";
import { OLError, resolveMany, type MatchInput } from "../lib/openLibrary";
import {
  allVerdictsPayload,
  canGenerateProfile,
  explanationCacheKey,
  isProfileArmed,
  mainCooldownRemaining,
  ownedTitleAuthorKeys,
  ownedTitlesPayload,
  ownedWorkKeys,
  ratedCount,
  recentVerdictsPayload,
  rejectionsPayload,
  rejectedTitleAuthorKeys,
  rejectedWorkKeys,
} from "../lib/selectors";

/* ------------------------------ état ------------------------------- */

export interface AppState {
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
  /* volatile, jamais persisté */
  online: boolean;
  storageFull: boolean;
  aiBusy: Partial<Record<ClaudeAction, boolean>>;
  rateLimitedUntil: number | null;
}

function readDomains(rawMeta: Meta): ExportData {
  return {
    meta: rawMeta,
    library: readKey(KEYS.library, librarySchema, () => []),
    profile: readKey(KEYS.profile, profileSchema, () => null),
    recs: readKey(KEYS.recs, recsSchema, defaultRecs),
    feed: readKey(KEYS.feed, feedSchema, () => []),
    rejects: readKey(KEYS.rejects, rejectsSchema, () => []),
    prefs: readKey(KEYS.prefs, prefsSchema, defaultPrefs),
    cache: readKey(KEYS.cache, cacheSchema, () => ({})),
    threads: readKey(KEYS.threads, threadsSchema, () => ({})),
    chatCache: readKey(KEYS.chatCache, cacheSchema, () => ({})),
  };
}

function loadAll(): AppState {
  const rawMeta = readKey(KEYS.meta, metaSchema, defaultMeta);
  if (rawMeta.schemaVersion < SCHEMA_VERSION) {
    /* Migration globale : on assemble, on migre, on revalide, on réécrit. */
    const assembled = readDomains(rawMeta);
    const migrated = exportDataSchema.parse(migrate(assembled, rawMeta.schemaVersion));
    migrated.meta.schemaVersion = SCHEMA_VERSION;
    safeSet(KEYS.meta, migrated.meta);
    safeSet(KEYS.library, migrated.library);
    safeSet(KEYS.profile, migrated.profile);
    safeSet(KEYS.recs, migrated.recs);
    safeSet(KEYS.feed, migrated.feed);
    safeSet(KEYS.rejects, migrated.rejects);
    safeSet(KEYS.prefs, migrated.prefs);
    safeSet(KEYS.cache, migrated.cache);
    safeSet(KEYS.threads, migrated.threads);
    safeSet(KEYS.chatCache, migrated.chatCache);
    return {
      ...migrated,
      online: typeof navigator === "undefined" ? true : navigator.onLine,
      storageFull: false,
      aiBusy: {},
      rateLimitedUntil: null,
    };
  }
  return {
    ...readDomains(rawMeta),
    online: typeof navigator === "undefined" ? true : navigator.onLine,
    storageFull: false,
    aiBusy: {},
    rateLimitedUntil: null,
  };
}

/* ----------------------------- reducer ----------------------------- */

type ReducerAction =
  | { type: "ADD_BOOK"; book: Book; signalDelta: number }
  | { type: "UPDATE_BOOK"; id: string; patch: Partial<Book>; signalDelta: number }
  | { type: "REMOVE_BOOK"; id: string; signalDelta: number }
  | { type: "RESTORE_BOOK"; book: Book; index: number }
  | { type: "IMPORT_BOOKS"; books: Book[]; signalDelta: number }
  | { type: "SET_PREFS"; prefs: Prefs }
  | { type: "SET_MAIN_BATCH"; batch: RecoBatch; at: string }
  | { type: "SET_CONTEXTUAL_BATCH"; batch: RecoBatch }
  | { type: "CLOSE_CONTEXTUAL" }
  | { type: "MARK_RECO"; kind: "main" | "contextual"; recoId: string; status: RecoStatus }
  | { type: "ADD_REJECTION"; rejection: Rejection }
  | { type: "REHABILITATE"; workKey: string }
  | { type: "SET_PROFILE"; profile: ReaderProfile }
  | { type: "SET_PROFILE_AUTO_TRIED"; count: number }
  | { type: "CACHE_EXPLANATION"; key: string; text: string; at: string }
  | { type: "TOUCH_EXPLANATION"; key: string; at: string }
  | { type: "ADD_CHAT_EXCHANGE"; workKey: string; messages: ChatMessage[] }
  | { type: "CACHE_CHAT"; key: string; text: string; at: string }
  | { type: "SET_ONLINE"; online: boolean }
  | { type: "SET_STORAGE_FULL"; full: boolean }
  | { type: "SET_AI_BUSY"; action: ClaudeAction; busy: boolean }
  | { type: "SET_RATE_LIMITED_UNTIL"; until: number | null }
  | { type: "REPLACE_ALL"; data: ExportData }
  | { type: "SYNC_EVICTED"; cache: ExplanationCache; chatCache: ExplanationCache; feed: RecoBatch[] };

function archiveBatch(batch: RecoBatch): RecoBatch {
  return {
    ...batch,
    items: batch.items.map((r) => (r.status === "active" ? { ...r, status: "archived" } : r)),
  };
}

function bumpSignal(meta: Meta, delta: number): Meta {
  return delta > 0 ? { ...meta, signalSeq: meta.signalSeq + delta } : meta;
}

function reducer(state: AppState, action: ReducerAction): AppState {
  switch (action.type) {
    case "ADD_BOOK":
      return {
        ...state,
        library: [action.book, ...state.library],
        meta: bumpSignal(state.meta, action.signalDelta),
      };
    case "UPDATE_BOOK":
      return {
        ...state,
        library: state.library.map((b) => (b.id === action.id ? { ...b, ...action.patch } : b)),
        meta: bumpSignal(state.meta, action.signalDelta),
      };
    case "REMOVE_BOOK": {
      const book = state.library.find((b) => b.id === action.id);
      if (!book) return state;
      const library = state.library.filter((b) => b.id !== action.id);
      /* Cascade : explications, fil de conversation et réponses en cache
       * de ce livre partent avec lui. */
      let cache = state.cache;
      let chatCache = state.chatCache;
      let threads = state.threads;
      const workKey = book.ol?.workKey;
      if (workKey) {
        const prefix = `${workKey}|`;
        const dropByPrefix = (record: ExplanationCache): ExplanationCache => {
          const orphans = Object.keys(record).filter((k) => k.startsWith(prefix));
          if (orphans.length === 0) return record;
          const next = { ...record };
          for (const k of orphans) delete next[k];
          return next;
        };
        cache = dropByPrefix(cache);
        chatCache = dropByPrefix(chatCache);
        if (threads[workKey]) {
          threads = { ...threads };
          delete threads[workKey];
        }
      }
      return {
        ...state,
        library,
        cache,
        chatCache,
        threads,
        meta: bumpSignal(state.meta, action.signalDelta),
      };
    }
    case "RESTORE_BOOK": {
      const library = state.library.slice();
      const at = Math.min(Math.max(action.index, 0), library.length);
      library.splice(at, 0, action.book);
      return { ...state, library };
    }
    case "IMPORT_BOOKS":
      return {
        ...state,
        library: [...action.books, ...state.library],
        meta: bumpSignal(state.meta, action.signalDelta),
      };
    case "SET_PREFS": {
      const p = state.prefs;
      const n = action.prefs;
      if (
        p.audacity === n.audacity &&
        p.density === n.density &&
        p.pace === n.pace &&
        p.length === n.length
      ) {
        return state;
      }
      return { ...state, prefs: n };
    }
    case "SET_MAIN_BATCH": {
      const feed = state.recs.main ? capFeed([archiveBatch(state.recs.main), ...state.feed]) : state.feed;
      return {
        ...state,
        recs: { ...state.recs, main: action.batch },
        feed,
        meta: { ...state.meta, lastMainGenAt: action.at },
      };
    }
    case "SET_CONTEXTUAL_BATCH": {
      const feed = state.recs.contextual
        ? capFeed([archiveBatch(state.recs.contextual), ...state.feed])
        : state.feed;
      return { ...state, recs: { ...state.recs, contextual: action.batch }, feed };
    }
    case "CLOSE_CONTEXTUAL": {
      if (!state.recs.contextual) return state;
      return {
        ...state,
        recs: { ...state.recs, contextual: null },
        feed: capFeed([archiveBatch(state.recs.contextual), ...state.feed]),
      };
    }
    case "MARK_RECO": {
      const batch = state.recs[action.kind];
      if (!batch) return state;
      const next: RecoBatch = {
        ...batch,
        items: batch.items.map((r) => (r.id === action.recoId ? { ...r, status: action.status } : r)),
      };
      return { ...state, recs: { ...state.recs, [action.kind]: next } };
    }
    case "ADD_REJECTION":
      return { ...state, rejects: [action.rejection, ...state.rejects] };
    case "REHABILITATE":
      return { ...state, rejects: state.rejects.filter((r) => r.workKey !== action.workKey) };
    case "SET_PROFILE":
      return { ...state, profile: action.profile };
    case "SET_PROFILE_AUTO_TRIED":
      return { ...state, meta: { ...state.meta, profileAutoTriedAtCount: action.count } };
    case "CACHE_EXPLANATION":
      return {
        ...state,
        cache: capCache({ ...state.cache, [action.key]: { text: action.text, lastUsedAt: action.at } }),
      };
    case "TOUCH_EXPLANATION": {
      const entry = state.cache[action.key];
      if (!entry) return state;
      return {
        ...state,
        cache: { ...state.cache, [action.key]: { ...entry, lastUsedAt: action.at } },
      };
    }
    case "ADD_CHAT_EXCHANGE": {
      const thread = state.threads[action.workKey] ?? { messages: [] };
      if (thread.messages.length >= THREAD_MAX_MESSAGES) return state;
      const messages = [...thread.messages, ...action.messages].slice(0, THREAD_MAX_MESSAGES);
      return {
        ...state,
        threads: capThreads({ ...state.threads, [action.workKey]: { messages } }),
      };
    }
    case "CACHE_CHAT":
      return {
        ...state,
        chatCache: capCache({
          ...state.chatCache,
          [action.key]: { text: action.text, lastUsedAt: action.at },
        }),
      };
    case "SET_ONLINE":
      if (state.online === action.online) return state;
      return { ...state, online: action.online };
    case "SET_STORAGE_FULL":
      if (state.storageFull === action.full) return state;
      return { ...state, storageFull: action.full };
    case "SET_AI_BUSY":
      return { ...state, aiBusy: { ...state.aiBusy, [action.action]: action.busy } };
    case "SET_RATE_LIMITED_UNTIL":
      return { ...state, rateLimitedUntil: action.until };
    case "REPLACE_ALL":
      return {
        ...state,
        meta: { ...action.data.meta, schemaVersion: SCHEMA_VERSION },
        library: action.data.library,
        profile: action.data.profile,
        recs: action.data.recs,
        feed: action.data.feed,
        rejects: action.data.rejects,
        prefs: action.data.prefs,
        cache: action.data.cache,
        threads: action.data.threads,
        chatCache: action.data.chatCache,
      };
    case "SYNC_EVICTED":
      return { ...state, cache: action.cache, chatCache: action.chatCache, feed: action.feed };
    default:
      return state;
  }
}

/* --------------------------- résultats ------------------------------ */

export type FailureCode =
  | ClaudeErrorCode
  | "lean"
  | "ol_unreachable"
  | "guard"
  | "not_enough_rated";

export type ActionResult = { ok: true } | { ok: false; code: FailureCode };
export type ExplainOutcome = { ok: true; text: string } | { ok: false; code: FailureCode };
export type ParseOutcome =
  | { ok: true; items: { title: string; author: string | null }[] }
  | { ok: false; code: FailureCode };
export type ImportSummary = {
  books: number;
  rejects: number;
  profileDate: string | null;
  data: ExportData;
};
export type ImportReadOutcome = { ok: true; summary: ImportSummary } | { ok: false; message: string };

export interface AddBookInput {
  title: string;
  author: string;
  ol: OpenLibraryRef | null;
  status: BookStatus;
  verdict: Verdict | null;
  abandonedAt: string | null;
}

export interface ImportRowInput {
  title: string;
  author: string;
  ol: OpenLibraryRef | null;
  verdict: Verdict | null;
}

/* --------------------------- contexte ------------------------------- */

interface StoreActions {
  addBookManual(input: AddBookInput): { ok: boolean; duplicate?: boolean };
  updateBook(id: string, patch: Partial<Book>): void;
  deleteBook(id: string): { book: Book; index: number } | null;
  restoreBook(book: Book, index: number): void;
  importBooks(rows: ImportRowInput[], status: BookStatus): number;
  setPrefs(patch: Partial<Prefs>): void;
  resetPrefs(): void;
  generateMain(): Promise<ActionResult>;
  generateContextual(context: string): Promise<ActionResult>;
  closeContextual(): void;
  explain(reco: { workKey: string; title: string; author: string }): Promise<ExplainOutcome>;
  cachedExplanation(workKey: string): string | null;
  askBook(input: {
    workKey: string;
    title: string;
    author: string;
    question: string;
  }): Promise<ExplainOutcome>;
  generateProfile(kind: "manual" | "auto"): Promise<ActionResult>;
  parseImportPacket(raw: string): Promise<ParseOutcome>;
  addRecoToLibrary(kind: "main" | "contextual", recoId: string): void;
  rejectReco(kind: "main" | "contextual", recoId: string, reason: string | null): void;
  rehabilitate(workKey: string): void;
  buildExport(): ExportFile;
  readImportFile(text: string): ImportReadOutcome;
  applyImport(data: ExportData): void;
  noteOnline(online: boolean): void;
}

const StateContext = createContext<AppState | null>(null);
const ActionsContext = createContext<StoreActions | null>(null);

export function useAppState(): AppState {
  const s = useContext(StateContext);
  if (!s) throw new Error("useAppState hors du fournisseur");
  return s;
}

export function useActions(): StoreActions {
  const a = useContext(ActionsContext);
  if (!a) throw new Error("useActions hors du fournisseur");
  return a;
}

/** Horloge partagée pour les comptes à rebours (gel 429, anti-rafale). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/* --------------------------- fournisseur ---------------------------- */

const RATE_LIMIT_FREEZE_MS = 60_000;
const MAIN_KEEP = 5;
const MAIN_MIN = 3;
const CONTEXTUAL_KEEP = 3;
const CONTEXTUAL_MIN = 2;

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, loadAll);
  const stateRef = useRef(state);
  stateRef.current = state;

  /* Persistance par domaine : n'écrit que ce qui a changé. */
  const prevRef = useRef(state);
  useEffect(() => {
    const prev = prevRef.current;
    if (state.meta !== prev.meta) safeSet(KEYS.meta, state.meta);
    if (state.library !== prev.library) safeSet(KEYS.library, state.library);
    if (state.profile !== prev.profile) safeSet(KEYS.profile, state.profile);
    if (state.recs !== prev.recs) safeSet(KEYS.recs, state.recs);
    if (state.feed !== prev.feed) safeSet(KEYS.feed, state.feed);
    if (state.rejects !== prev.rejects) safeSet(KEYS.rejects, state.rejects);
    if (state.prefs !== prev.prefs) safeSet(KEYS.prefs, state.prefs);
    if (state.cache !== prev.cache) safeSet(KEYS.cache, state.cache);
    if (state.threads !== prev.threads) safeSet(KEYS.threads, state.threads);
    if (state.chatCache !== prev.chatCache) safeSet(KEYS.chatCache, state.chatCache);
    prevRef.current = state;
  }, [state]);

  /* Détection hors ligne : événements navigateur + échecs réseau. */
  useEffect(() => {
    const goOnline = () => dispatch({ type: "SET_ONLINE", online: true });
    const goOffline = () => dispatch({ type: "SET_ONLINE", online: false });
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
    };
  }, []);

  /* Bandeau « navigateur plein » et resynchronisation après purge d'urgence. */
  useEffect(() => {
    setStorageFullListener(() => dispatch({ type: "SET_STORAGE_FULL", full: true }));
    setEvictionListener(() => {
      dispatch({
        type: "SYNC_EVICTED",
        cache: readKey(KEYS.cache, cacheSchema, () => ({})),
        chatCache: readKey(KEYS.chatCache, cacheSchema, () => ({})),
        feed: readKey(KEYS.feed, feedSchema, () => []),
      });
    });
    return () => {
      setStorageFullListener(null);
      setEvictionListener(null);
    };
  }, []);

  const actions = useMemo<StoreActions>(() => {
    const get = () => stateRef.current;

    const setBusy = (action: ClaudeAction, busy: boolean) =>
      dispatch({ type: "SET_AI_BUSY", action, busy });

    const noteOnline = (online: boolean) => dispatch({ type: "SET_ONLINE", online });

    /** Traduit une erreur d'appel IA en résultat, avec effets de bord (gel, hors ligne). */
    const failFrom = (e: unknown): { ok: false; code: FailureCode } => {
      if (e instanceof ClaudeError) {
        if (e.code === "rate_limited") {
          dispatch({ type: "SET_RATE_LIMITED_UNTIL", until: Date.now() + RATE_LIMIT_FREEZE_MS });
        }
        if (e.code === "offline") noteOnline(false);
        return { ok: false, code: e.code };
      }
      if (e instanceof OLError) {
        if (e.kind === "network") noteOnline(false);
        return { ok: false, code: "ol_unreachable" };
      }
      return { ok: false, code: "upstream" };
    };

    const aiAllowed = (): boolean => {
      const s = get();
      if (!s.online) return false;
      if (s.rateLimitedUntil !== null && Date.now() < s.rateLimitedUntil) return false;
      return true;
    };

    /** Pipeline de vérification des recommandations (SPEC §7.4). */
    const verifyRecommendations = async (
      proposals: { title: string; author: string; originalTitle: string | null }[],
      keep: number,
    ): Promise<Recommendation[]> => {
      const s = get();
      const ownedKeys = ownedTitleAuthorKeys(s.library);
      const blacklistTitleKeys = rejectedTitleAuthorKeys(s.rejects);
      const seen = new Set<string>();
      const candidates = proposals.filter((p) => {
        const key = titleAuthorKey(p.title, p.author);
        if (seen.has(key)) return false;
        seen.add(key);
        if (ownedKeys.has(key)) return false;
        if (blacklistTitleKeys.has(key)) return false;
        return true;
      });
      const inputs: MatchInput[] = candidates.map((c) => ({
        title: c.title,
        author: c.author,
        originalTitle: c.originalTitle,
      }));
      const outcomes = await resolveMany(inputs, { lenient: false });
      noteOnline(true);
      const ownedWk = ownedWorkKeys(s.library);
      const rejectedWk = rejectedWorkKeys(s.rejects);
      const usedWk = new Set<string>();
      const verified: Recommendation[] = [];
      for (let i = 0; i < candidates.length && verified.length < keep; i++) {
        const ref = outcomes[i]?.ref ?? null;
        if (!ref) continue; /* aucun candidat crédible : écartée en silence */
        if (ownedWk.has(ref.workKey) || rejectedWk.has(ref.workKey) || usedWk.has(ref.workKey)) {
          continue;
        }
        usedWk.add(ref.workKey);
        verified.push({
          id: crypto.randomUUID(),
          title: candidates[i].title,
          author: candidates[i].author,
          ol: ref,
          status: "active",
        });
      }
      return verified;
    };

    const buildRecommendPayload = (context: string | null) => {
      const s = get();
      const p = s.prefs;
      return {
        profile: s.profile ? s.profile.text : null,
        recentVerdicts: recentVerdictsPayload(s.library),
        rejections: rejectionsPayload(s.rejects),
        ownedTitles: ownedTitlesPayload(s.library),
        audacity: p.audacity,
        /* Un axe au neutre n'est pas envoyé : on ne pollue pas le contexte. */
        ...(p.density !== "any" ? { density: p.density } : {}),
        ...(p.pace !== "any" ? { pace: p.pace } : {}),
        ...(p.length !== "any" ? { length: p.length } : {}),
        context,
        count: 10,
      };
    };

    return {
      addBookManual(input) {
        const s = get();
        const dup =
          (input.ol && s.library.some((b) => b.ol?.workKey === input.ol?.workKey)) ||
          s.library.some(
            (b) => titleAuthorKey(b.title, b.author) === titleAuthorKey(input.title, input.author),
          );
        if (dup) return { ok: false, duplicate: true };
        const now = new Date().toISOString();
        const verdict = input.status === "finished" ? input.verdict : null;
        const book: Book = {
          id: crypto.randomUUID(),
          title: input.title.trim(),
          author: input.author.trim(),
          status: input.status,
          verdict,
          verdictNote: null,
          abandonedAt: verdict === "abandoned" ? input.abandonedAt : null,
          addedAt: now,
          finishedAt: verdict ? now : null,
          ol: input.ol,
          origin: "manual",
        };
        dispatch({ type: "ADD_BOOK", book, signalDelta: verdict ? 1 : 0 });
        return { ok: true };
      },

      updateBook(id, patch) {
        const s = get();
        const book = s.library.find((b) => b.id === id);
        if (!book) return;
        const next = { ...book, ...patch };
        /* Cohérence : le verdict n'existe que lecture close. */
        if (next.status !== "finished") {
          next.verdict = null;
          next.abandonedAt = null;
          next.finishedAt = null;
        }
        if (next.verdict !== "abandoned") next.abandonedAt = null;
        if (next.verdict && !next.finishedAt) next.finishedAt = new Date().toISOString();
        const tasteChanged =
          next.verdict !== book.verdict ||
          (next.verdictNote ?? null) !== (book.verdictNote ?? null) ||
          (next.abandonedAt ?? null) !== (book.abandonedAt ?? null);
        dispatch({
          type: "UPDATE_BOOK",
          id,
          patch: next,
          signalDelta: tasteChanged ? 1 : 0,
        });
      },

      deleteBook(id) {
        const s = get();
        const index = s.library.findIndex((b) => b.id === id);
        if (index === -1) return null;
        const book = s.library[index];
        /* Retirer un livre noté change le goût exprimé : signal +1. */
        dispatch({ type: "REMOVE_BOOK", id, signalDelta: book.verdict ? 1 : 0 });
        return { book, index };
      },

      restoreBook(book, index) {
        /* Annulation d'une suppression : pas un événement de goût. */
        dispatch({ type: "RESTORE_BOOK", book, index });
      },

      importBooks(rows, status) {
        const now = new Date().toISOString();
        let signalDelta = 0;
        const books: Book[] = rows.map((row) => {
          const verdict = status === "finished" ? row.verdict : null;
          if (verdict) signalDelta += 1;
          return {
            id: crypto.randomUUID(),
            title: row.title.trim(),
            author: row.author.trim(),
            status,
            verdict,
            verdictNote: null,
            abandonedAt: null,
            addedAt: now,
            finishedAt: verdict ? now : null,
            ol: row.ol,
            origin: "import",
          };
        });
        dispatch({ type: "IMPORT_BOOKS", books, signalDelta });
        return books.length;
      },

      setPrefs(patch) {
        dispatch({ type: "SET_PREFS", prefs: { ...get().prefs, ...patch } });
      },

      resetPrefs() {
        dispatch({ type: "SET_PREFS", prefs: defaultPrefs() });
      },

      async generateMain() {
        const s = get();
        if (!aiAllowed() || s.aiBusy.recommend) return { ok: false, code: "guard" };
        if (mainCooldownRemaining(s.meta, Date.now()) > 0) return { ok: false, code: "guard" };
        setBusy("recommend", true);
        try {
          const data = await callClaude<RecommendResult>("recommend", buildRecommendPayload(null));
          noteOnline(true);
          const verified = await verifyRecommendations(data.recommendations ?? [], MAIN_KEEP);
          if (verified.length < MAIN_MIN) return { ok: false, code: "lean" };
          const current = get();
          const batch: RecoBatch = {
            id: crypto.randomUUID(),
            kind: "main",
            generatedAt: new Date().toISOString(),
            audacity: current.prefs.audacity,
            density: current.prefs.density,
            pace: current.prefs.pace,
            length: current.prefs.length,
            context: null,
            profileFingerprint: current.profile?.fingerprint ?? null,
            signalSeq: current.meta.signalSeq,
            items: verified,
          };
          dispatch({ type: "SET_MAIN_BATCH", batch, at: batch.generatedAt });
          return { ok: true };
        } catch (e) {
          return failFrom(e);
        } finally {
          setBusy("recommend", false);
        }
      },

      async generateContextual(context) {
        const s = get();
        if (!aiAllowed() || s.aiBusy.recommend) return { ok: false, code: "guard" };
        const trimmed = context.trim();
        if (!trimmed) return { ok: false, code: "guard" };
        setBusy("recommend", true);
        try {
          const data = await callClaude<RecommendResult>(
            "recommend",
            buildRecommendPayload(trimmed),
          );
          noteOnline(true);
          const verified = await verifyRecommendations(data.recommendations ?? [], CONTEXTUAL_KEEP);
          if (verified.length < CONTEXTUAL_MIN) return { ok: false, code: "lean" };
          const current = get();
          const batch: RecoBatch = {
            id: crypto.randomUUID(),
            kind: "contextual",
            generatedAt: new Date().toISOString(),
            audacity: current.prefs.audacity,
            density: current.prefs.density,
            pace: current.prefs.pace,
            length: current.prefs.length,
            context: trimmed,
            profileFingerprint: current.profile?.fingerprint ?? null,
            signalSeq: current.meta.signalSeq,
            items: verified,
          };
          dispatch({ type: "SET_CONTEXTUAL_BATCH", batch });
          return { ok: true };
        } catch (e) {
          return failFrom(e);
        } finally {
          setBusy("recommend", false);
        }
      },

      closeContextual() {
        dispatch({ type: "CLOSE_CONTEXTUAL" });
      },

      cachedExplanation(workKey) {
        const s = get();
        const key = explanationCacheKey(workKey, s.profile, s.library);
        return s.cache[key]?.text ?? null;
      },

      async explain(reco) {
        const s = get();
        const key = explanationCacheKey(reco.workKey, s.profile, s.library);
        const hit = s.cache[key];
        if (hit) {
          dispatch({ type: "TOUCH_EXPLANATION", key, at: new Date().toISOString() });
          return { ok: true, text: hit.text };
        }
        if (!aiAllowed() || s.aiBusy.explain) return { ok: false, code: "guard" };
        setBusy("explain", true);
        try {
          /* Anti-répétition (SPEC §5.3) : les trois dernières notes servent de
           * contre-exemples, et l'angle d'attaque tourne à chaque note. */
          const previousExplanations = Object.values(s.cache)
            .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
            .slice(0, 3)
            .map((e) => e.text);
          const angles = ["kinship", "contrast", "text", "reader"] as const;
          const payload = {
            book: { title: reco.title, author: reco.author },
            profile: s.profile ? s.profile.text : null,
            fallbackVerdicts: s.profile ? null : recentVerdictsPayload(s.library),
            previousExplanations,
            angle: angles[Object.keys(s.cache).length % angles.length],
          };
          const data = await callClaude<ExplainResult>("explain", payload);
          noteOnline(true);
          const text = (data.explanation ?? "").trim();
          dispatch({ type: "CACHE_EXPLANATION", key, text, at: new Date().toISOString() });
          return { ok: true, text };
        } catch (e) {
          return failFrom(e);
        } finally {
          setBusy("explain", false);
        }
      },

      async askBook({ workKey, title, author, question }) {
        const s = get();
        const q = question.trim();
        if (!q) return { ok: false, code: "guard" };
        const thread = s.threads[workKey] ?? { messages: [] };
        /* Plafond : la question et sa réponse doivent tenir dans le fil. */
        if (thread.messages.length > THREAD_MAX_MESSAGES - 2) {
          return { ok: false, code: "guard" };
        }
        const now = () => new Date().toISOString();
        const cacheKey = `${workKey}|${fnv1a(norm(q))}`;
        const hit = s.chatCache[cacheKey];
        if (hit) {
          /* Question déjà posée sur ce livre : réponse servie du cache, zéro appel. */
          dispatch({
            type: "ADD_CHAT_EXCHANGE",
            workKey,
            messages: [
              { role: "user", text: q, at: now() },
              { role: "assistant", text: hit.text, at: now() },
            ],
          });
          return { ok: true, text: hit.text };
        }
        if (!aiAllowed() || s.aiBusy.chat) return { ok: false, code: "guard" };
        setBusy("chat", true);
        try {
          /* Contexte minimal : le livre, sa note de marge, le portrait, le fil.
           * Jamais la bibliothèque entière (SPEC §5.5). */
          const explanation =
            s.cache[explanationCacheKey(workKey, s.profile, s.library)]?.text ??
            Object.entries(s.cache).find(([k]) => k.startsWith(`${workKey}|`))?.[1].text ??
            null;
          const payload = {
            book: { title, author },
            explanation,
            profile: s.profile ? s.profile.text : null,
            history: thread.messages.map((m) => ({ role: m.role, text: m.text })),
            question: q,
          };
          const data = await callClaude<ChatResult>("chat", payload);
          noteOnline(true);
          const text = (data.answer ?? "").trim();
          dispatch({
            type: "ADD_CHAT_EXCHANGE",
            workKey,
            messages: [
              { role: "user", text: q, at: now() },
              { role: "assistant", text, at: now() },
            ],
          });
          dispatch({ type: "CACHE_CHAT", key: cacheKey, text, at: now() });
          return { ok: true, text };
        } catch (e) {
          return failFrom(e);
        } finally {
          setBusy("chat", false);
        }
      },

      async generateProfile(kind) {
        const s = get();
        const rated = ratedCount(s.library);
        if (!aiAllowed() || s.aiBusy.profile) return { ok: false, code: "guard" };
        if (kind === "manual" && !canGenerateProfile(rated)) {
          return { ok: false, code: "not_enough_rated" };
        }
        if (kind === "auto") {
          if (!isProfileArmed(s.profile, rated)) return { ok: false, code: "guard" };
          if (s.meta.profileAutoTriedAtCount === rated) return { ok: false, code: "guard" };
          /* Une seule tentative automatique par franchissement, échec compris. */
          dispatch({ type: "SET_PROFILE_AUTO_TRIED", count: rated });
        }
        setBusy("profile", true);
        try {
          const payload = { verdicts: allVerdictsPayload(s.library), ratedCount: rated };
          const data = await callClaude<ProfileResult>("profile", payload);
          noteOnline(true);
          const text = (data.profile ?? "").trim();
          const profile: ReaderProfile = {
            text,
            generatedAt: new Date().toISOString(),
            ratedCount: rated,
            signalSeq: get().meta.signalSeq,
            fingerprint: fnv1a(text),
          };
          dispatch({ type: "SET_PROFILE", profile });
          return { ok: true };
        } catch (e) {
          return failFrom(e);
        } finally {
          setBusy("profile", false);
        }
      },

      async parseImportPacket(raw) {
        if (!aiAllowed()) return { ok: false, code: "guard" };
        try {
          const data = await callClaude<ParseImportResult>("parse_import", { raw });
          noteOnline(true);
          const items = (data.items ?? [])
            .filter((it) => typeof it.title === "string" && it.title.trim().length > 0)
            .map((it) => ({
              title: it.title.trim(),
              author: typeof it.author === "string" && it.author.trim() ? it.author.trim() : null,
            }));
          return { ok: true, items };
        } catch (e) {
          return failFrom(e);
        }
      },

      addRecoToLibrary(kind, recoId) {
        const s = get();
        const batch = s.recs[kind];
        const reco = batch?.items.find((r) => r.id === recoId);
        if (!reco) return;
        const now = new Date().toISOString();
        const book: Book = {
          id: crypto.randomUUID(),
          title: reco.title,
          author: reco.author,
          status: "to_read",
          verdict: null,
          verdictNote: null,
          abandonedAt: null,
          addedAt: now,
          finishedAt: null,
          ol: reco.ol,
          origin: "recommendation",
        };
        dispatch({ type: "ADD_BOOK", book, signalDelta: 0 });
        dispatch({ type: "MARK_RECO", kind, recoId, status: "added" });
      },

      rejectReco(kind, recoId, reason) {
        const s = get();
        const batch = s.recs[kind];
        const reco = batch?.items.find((r) => r.id === recoId);
        if (!reco) return;
        dispatch({ type: "MARK_RECO", kind, recoId, status: "rejected" });
        dispatch({
          type: "ADD_REJECTION",
          rejection: {
            workKey: reco.ol.workKey,
            title: reco.title,
            author: reco.author,
            reason: reason && reason.trim() ? reason.trim() : null,
            rejectedAt: new Date().toISOString(),
          },
        });
      },

      rehabilitate(workKey) {
        dispatch({ type: "REHABILITATE", workKey });
      },

      buildExport() {
        const s = get();
        const file: ExportFile = {
          app: "margin",
          schemaVersion: SCHEMA_VERSION,
          exportedAt: new Date().toISOString(),
          data: {
            meta: s.meta,
            library: s.library,
            profile: s.profile,
            recs: s.recs,
            feed: s.feed,
            rejects: s.rejects,
            prefs: s.prefs,
            cache: s.cache,
            threads: s.threads,
            chatCache: s.chatCache,
          },
        };
        return file;
      },

      readImportFile(text) {
        let raw: unknown;
        try {
          raw = JSON.parse(text);
        } catch {
          return { ok: false, message: "Ce fichier n'est pas un JSON valide." };
        }
        const envelope = exportEnvelopeSchema.safeParse(raw);
        if (!envelope.success) {
          return { ok: false, message: "Ce fichier ne ressemble pas à un export Bookiné." };
        }
        let migrated: unknown;
        try {
          migrated = migrate(envelope.data.data, envelope.data.schemaVersion);
        } catch (e) {
          if (e instanceof FutureVersionError) return { ok: false, message: e.message };
          return { ok: false, message: "La migration de cet export a échoué." };
        }
        const parsed = exportDataSchema.safeParse(migrated);
        if (!parsed.success) {
          return { ok: false, message: "Le contenu de cet export est illisible." };
        }
        const data = parsed.data;
        return {
          ok: true,
          summary: {
            books: data.library.length,
            rejects: data.rejects.length,
            profileDate: data.profile ? data.profile.generatedAt : null,
            data,
          },
        };
      },

      applyImport(data) {
        dispatch({ type: "REPLACE_ALL", data });
      },

      noteOnline(online) {
        dispatch({ type: "SET_ONLINE", online });
      },
    };
  }, []);

  return (
    <StateContext.Provider value={state}>
      <ActionsContext.Provider value={actions}>{children}</ActionsContext.Provider>
    </StateContext.Provider>
  );
}
