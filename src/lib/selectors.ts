/** Dérivations pures : péremption, statistiques, filtres, charges utiles IA. */

import type {
  Book,
  Meta,
  Prefs,
  ReaderProfile,
  RecoBatch,
  Rejection,
  Verdict,
} from "./schema";
import { fnv1a } from "./fingerprint";
import { titleAuthorKey } from "./normalize";

export const MAIN_GEN_COOLDOWN_MS = 30_000;
export const STALE_SIGNAL_DELTA = 3;
export const PROFILE_REGEN_DELTA = 10;
export const PROFILE_MIN_RATED = 6;

/** Livres notés : verdict posé. */
export function ratedBooks(library: Book[]): Book[] {
  return library.filter((b) => b.verdict !== null);
}

export function ratedCount(library: Book[]): number {
  return ratedBooks(library).length;
}

/** Liste principale « à rafraîchir » (SPEC §3.2) : signaux, réglages, portrait. */
export function isMainStale(
  meta: Meta,
  prefs: Prefs,
  profile: ReaderProfile | null,
  main: RecoBatch | null,
): boolean {
  if (!main) return false;
  if (meta.signalSeq - main.signalSeq >= STALE_SIGNAL_DELTA) return true;
  if (
    prefs.audacity !== main.audacity ||
    prefs.density !== main.density ||
    prefs.pace !== main.pace ||
    prefs.length !== main.length
  ) {
    return true;
  }
  if ((profile?.fingerprint ?? null) !== main.profileFingerprint) return true;
  return false;
}

/** Portrait « armé » pour régénération automatique (SPEC §3.2 et §8.5). */
export function isProfileArmed(profile: ReaderProfile | null, rated: number): boolean {
  return profile !== null && rated - profile.ratedCount >= PROFILE_REGEN_DELTA;
}

export function canGenerateProfile(rated: number): boolean {
  return rated >= PROFILE_MIN_RATED;
}

/** Empreinte de repli quand aucun portrait n'existe (SPEC §8.3). */
export function verdictsFingerprint(library: Book[]): string {
  const compact = ratedBooks(library)
    .map((b) => `${b.title}|${b.author}|${b.verdict}`)
    .sort()
    .join(";");
  return `v:${fnv1a(compact)}`;
}

/** Clé de cache d'une explication : workKey + empreinte du goût. */
export function explanationCacheKey(
  workKey: string,
  profile: ReaderProfile | null,
  library: Book[],
): string {
  const fp = profile ? profile.fingerprint : verdictsFingerprint(library);
  return `${workKey}|${fp}`;
}

/** Secondes restantes avant la prochaine génération principale autorisée. */
export function mainCooldownRemaining(meta: Meta, now: number): number {
  if (!meta.lastMainGenAt) return 0;
  const last = Date.parse(meta.lastMainGenAt);
  if (Number.isNaN(last)) return 0;
  const elapsed = now - last;
  return elapsed >= MAIN_GEN_COOLDOWN_MS ? 0 : Math.ceil((MAIN_GEN_COOLDOWN_MS - elapsed) / 1000);
}

/* ---------------------- statistiques (SPEC §12) ---------------------- */

export interface LibraryStats {
  finished: number;
  reading: number;
  toRead: number;
  loved: number;
  disliked: number;
  abandoned: number;
  abandonRate: number; // pourcentage entier
  ratedThisYear: number;
}

export function libraryStats(library: Book[], now: Date): LibraryStats {
  const year = now.getFullYear();
  let finished = 0;
  let reading = 0;
  let toRead = 0;
  let loved = 0;
  let disliked = 0;
  let abandoned = 0;
  let ratedThisYear = 0;
  for (const b of library) {
    if (b.status === "finished") finished++;
    else if (b.status === "reading") reading++;
    else toRead++;
    if (b.verdict === "loved") loved++;
    else if (b.verdict === "disliked") disliked++;
    else if (b.verdict === "abandoned") abandoned++;
    if (b.verdict !== null && b.finishedAt) {
      const d = new Date(b.finishedAt);
      if (!Number.isNaN(d.getTime()) && d.getFullYear() === year) ratedThisYear++;
    }
  }
  const rated = loved + disliked + abandoned;
  const abandonRate = rated === 0 ? 0 : Math.round((abandoned / rated) * 100);
  return { finished, reading, toRead, loved, disliked, abandoned, abandonRate, ratedThisYear };
}

/* ------------------- charges utiles des appels IA ------------------- */

export interface VerdictPayloadItem {
  title: string;
  author: string;
  verdict: Verdict;
  abandonedAt?: string;
  note?: string;
}

/** Les 25 derniers verdicts détaillés, du plus récent au plus ancien. */
export function recentVerdictsPayload(library: Book[], limit = 25): VerdictPayloadItem[] {
  return ratedBooks(library)
    .slice()
    .sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? ""))
    .slice(0, limit)
    .map((b) => {
      const item: VerdictPayloadItem = {
        title: b.title,
        author: b.author,
        verdict: b.verdict as Verdict,
      };
      if (b.abandonedAt) item.abandonedAt = b.abandonedAt;
      if (b.verdictNote) item.note = b.verdictNote;
      return item;
    });
}

/**
 * Les verdicts pour le portrait, plafonnés aux 120 plus récents.
 * Plafond resserré (200 avant) : la fonction Netlify meurt vers 10 s, un
 * contexte plus court laisse le temps à Sonnet d'écrire les deux paragraphes.
 */
export function allVerdictsPayload(library: Book[]): VerdictPayloadItem[] {
  return recentVerdictsPayload(library, 120);
}

export interface RejectionPayloadItem {
  title: string;
  author: string;
  reason?: string;
}

/** Jusqu'à 40 rejets récents avec raisons. */
export function rejectionsPayload(rejects: Rejection[], limit = 40): RejectionPayloadItem[] {
  return rejects
    .slice()
    .sort((a, b) => b.rejectedAt.localeCompare(a.rejectedAt))
    .slice(0, limit)
    .map((r) => {
      const item: RejectionPayloadItem = { title: r.title, author: r.author };
      if (r.reason) item.reason = r.reason;
      return item;
    });
}

/** Liste complète des titres possédés, titres seuls, pour exclusion. */
export function ownedTitlesPayload(library: Book[]): string[] {
  return library.map((b) => b.title);
}

/* --------------------- ensembles d'exclusion ------------------------ */

export function ownedWorkKeys(library: Book[]): Set<string> {
  const set = new Set<string>();
  for (const b of library) if (b.ol) set.add(b.ol.workKey);
  return set;
}

export function ownedTitleAuthorKeys(library: Book[]): Set<string> {
  return new Set(library.map((b) => titleAuthorKey(b.title, b.author)));
}

export function rejectedWorkKeys(rejects: Rejection[]): Set<string> {
  return new Set(rejects.map((r) => r.workKey));
}

export function rejectedTitleAuthorKeys(rejects: Rejection[]): Set<string> {
  return new Set(rejects.map((r) => titleAuthorKey(r.title, r.author)));
}

/** Un livre est un doublon s'il partage un workKey ou un couple titre + auteur normalisés. */
export function isDuplicate(
  library: Book[],
  candidate: { title: string; author: string; workKey?: string | null },
): boolean {
  if (candidate.workKey) {
    for (const b of library) {
      if (b.ol && b.ol.workKey === candidate.workKey) return true;
    }
  }
  const key = titleAuthorKey(candidate.title, candidate.author);
  return library.some((b) => titleAuthorKey(b.title, b.author) === key);
}
