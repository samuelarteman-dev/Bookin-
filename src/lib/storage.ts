import type { ZodType, ZodTypeDef } from "zod";
import type { ExplanationCache, RecoBatch, ThreadsState } from "./schema";
import { cacheSchema, feedSchema } from "./schema";

/** Clés localStorage séparées par domaine (SPEC §3.1).
 * Préfixe historique « margin. » conservé : le renommer détruirait les
 * données existantes. */
export const KEYS = {
  meta: "margin.meta",
  library: "margin.library",
  profile: "margin.profile",
  recs: "margin.recs",
  feed: "margin.feed",
  rejects: "margin.rejects",
  prefs: "margin.prefs",
  cache: "margin.cache.explanations",
  threads: "margin.threads",
  chatCache: "margin.cache.chat",
} as const;

export type StorageKey = (typeof KEYS)[keyof typeof KEYS];

/** Plafonds de prévention (SPEC §3.1 et §11). */
export const CACHE_MAX_ENTRIES = 200;
export const FEED_MAX_ITEMS = 300;
export const FEED_KEEP_ON_QUOTA = 20;
export const THREADS_MAX = 30;

let storageFullListener: (() => void) | null = null;
let evictionListener: (() => void) | null = null;

/** Le store s'abonne pour afficher le bandeau « navigateur plein ». */
export function setStorageFullListener(fn: (() => void) | null): void {
  storageFullListener = fn;
}

/** Le store s'abonne pour resynchroniser cache et fil après une purge d'urgence. */
export function setEvictionListener(fn: (() => void) | null): void {
  evictionListener = fn;
}

function isQuotaError(e: unknown): boolean {
  if (!(e instanceof DOMException)) return false;
  return (
    e.name === "QuotaExceededError" ||
    e.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    e.code === 22 ||
    e.code === 1014
  );
}

/**
 * Lecture validée d'une clé. Une clé absente rend le défaut sans écrire.
 * Une clé corrompue se réinitialise à son défaut avec un avertissement
 * console, sans toucher aux autres clés.
 */
export function readKey<T>(
  key: StorageKey,
  schema: ZodType<T, ZodTypeDef, unknown>,
  fallback: () => T,
): T {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(key);
  } catch {
    return fallback();
  }
  if (raw === null) return fallback();
  try {
    const parsed: unknown = JSON.parse(raw);
    return schema.parse(parsed);
  } catch (e) {
    console.warn(`Bookiné : clé « ${key} » corrompue, réinitialisée à sa valeur par défaut.`, e);
    const def = fallback();
    try {
      localStorage.setItem(key, JSON.stringify(def));
    } catch {
      /* le quota se traite à la prochaine écriture utile */
    }
    return def;
  }
}

function rawSet(key: StorageKey, serialized: string): void {
  localStorage.setItem(key, serialized);
}

/** Purge la moitié la plus ancienne d'un cache texte (par lastUsedAt). */
function purgeHalfCacheAt(key: StorageKey): void {
  const cache = readKey(key, cacheSchema, () => ({}) as ExplanationCache);
  const entries = Object.entries(cache).sort((a, b) =>
    a[1].lastUsedAt.localeCompare(b[1].lastUsedAt),
  );
  const keep = entries.slice(Math.ceil(entries.length / 2));
  const next: ExplanationCache = {};
  for (const [k, v] of keep) next[k] = v;
  try {
    rawSet(key, JSON.stringify(next));
  } catch {
    try {
      rawSet(key, "{}");
    } catch {
      /* rien de plus à tenter ici */
    }
  }
}

function purgeHalfCache(): void {
  purgeHalfCacheAt(KEYS.cache);
  purgeHalfCacheAt(KEYS.chatCache);
}

/** Ne garde que les lots du fil les plus récents (le fil est rangé du plus récent au plus ancien). */
function purgeFeedBeyond(keepBatches: number): void {
  const feed = readKey(KEYS.feed, feedSchema, () => [] as RecoBatch[]);
  try {
    rawSet(KEYS.feed, JSON.stringify(feed.slice(0, keepBatches)));
  } catch {
    try {
      rawSet(KEYS.feed, "[]");
    } catch {
      /* rien de plus à tenter ici */
    }
  }
}

/**
 * Écriture protégée (SPEC §11). Sur quota plein : purge de la moitié la plus
 * ancienne du cache d'explications, nouvelle tentative ; purge des lots du fil
 * au-delà des 20 plus récents, nouvelle tentative ; échec persistant : bandeau
 * permanent et signalement à l'appelant. Bibliothèque, profil, rejets,
 * préférences et méta ne sont jamais purgés automatiquement.
 */
export function safeSet(key: StorageKey, value: unknown): boolean {
  const serialized = JSON.stringify(value);
  try {
    rawSet(key, serialized);
    return true;
  } catch (e) {
    if (!isQuotaError(e)) {
      console.warn(`Bookiné : écriture impossible pour « ${key} ».`, e);
      return false;
    }
  }
  purgeHalfCache();
  try {
    rawSet(key, serialized);
    evictionListener?.();
    return true;
  } catch {
    /* on tente la purge suivante */
  }
  purgeFeedBeyond(FEED_KEEP_ON_QUOTA);
  try {
    rawSet(key, serialized);
    evictionListener?.();
    return true;
  } catch {
    evictionListener?.();
    storageFullListener?.();
    return false;
  }
}

/** Plafond permanent du cache d'explications : éviction par lastUsedAt. */
export function capCache(cache: ExplanationCache): ExplanationCache {
  const entries = Object.entries(cache);
  if (entries.length <= CACHE_MAX_ENTRIES) return cache;
  entries.sort((a, b) => b[1].lastUsedAt.localeCompare(a[1].lastUsedAt));
  const next: ExplanationCache = {};
  for (const [k, v] of entries.slice(0, CACHE_MAX_ENTRIES)) next[k] = v;
  return next;
}

/** Plafond permanent des fils de conversation : 30, éviction par dernier message. */
export function capThreads(threads: ThreadsState): ThreadsState {
  const entries = Object.entries(threads);
  if (entries.length <= THREADS_MAX) return threads;
  const lastAt = (t: ThreadsState[string]): string =>
    t.messages.length > 0 ? t.messages[t.messages.length - 1].at : "";
  entries.sort((a, b) => lastAt(b[1]).localeCompare(lastAt(a[1])));
  const next: ThreadsState = {};
  for (const [k, v] of entries.slice(0, THREADS_MAX)) next[k] = v;
  return next;
}

/** Plafond permanent du fil : 300 items au total, retrait des lots les plus anciens. */
export function capFeed(feed: RecoBatch[]): RecoBatch[] {
  let total = 0;
  const out: RecoBatch[] = [];
  for (const batch of feed) {
    if (total + batch.items.length > FEED_MAX_ITEMS && out.length > 0) break;
    out.push(batch);
    total += batch.items.length;
    if (total >= FEED_MAX_ITEMS) break;
  }
  return out;
}
