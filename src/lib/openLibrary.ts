import type { OpenLibraryRef } from "./schema";
import { lastNameToken, titleSimilarity, tokenInclusion } from "./normalize";

/** Document renvoyé par la recherche Open Library. */
export interface OLDoc {
  key: string;
  title?: string;
  author_name?: string[];
  cover_i?: number;
  first_publish_year?: number;
  edition_count?: number;
}

export type OLErrorKind = "network" | "http";

export class OLError extends Error {
  kind: OLErrorKind;
  constructor(kind: OLErrorKind, message: string) {
    super(message);
    this.name = "OLError";
    this.kind = kind;
  }
}

const SEARCH_BASE = "https://openlibrary.org/search.json";
const FIELDS = "key,title,author_name,cover_i,first_publish_year,edition_count";
const OL_TIMEOUT_MS = 8000;
const WAVE_SIZE = 3;
const WAVE_PAUSE_MS = 150;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Recherche brute : titre + auteur, ou requête libre sans auteur (SPEC §7.1). */
export async function searchOpenLibrary(title: string, author: string | null): Promise<OLDoc[]> {
  const url =
    author && author.trim().length > 0
      ? `${SEARCH_BASE}?title=${encodeURIComponent(title)}&author=${encodeURIComponent(author)}&fields=${FIELDS}&limit=5`
      : `${SEARCH_BASE}?q=${encodeURIComponent(title)}&fields=${FIELDS}&limit=5`;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), OL_TIMEOUT_MS);
  try {
    let res: Response;
    try {
      res = await fetch(url, { signal: ctrl.signal });
    } catch (e) {
      throw new OLError("network", e instanceof Error ? e.message : "échec réseau");
    }
    if (!res.ok) throw new OLError("http", `HTTP ${res.status}`);
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      throw new OLError("http", "réponse illisible");
    }
    const docs = (json as { docs?: unknown }).docs;
    return Array.isArray(docs) ? (docs as OLDoc[]).filter((d) => typeof d.key === "string") : [];
  } finally {
    clearTimeout(timer);
  }
}

export interface MatchInput {
  title: string;
  author: string | null;
  originalTitle?: string | null;
}

/**
 * Algorithme d'appariement (SPEC §7.3) : auteur exigé, titre tolérant.
 * Meilleur score retenu ; égalité départagée par edition_count décroissant.
 */
export function pickCredible(input: MatchInput, docs: OLDoc[]): OLDoc | null {
  const wantedLast = input.author ? lastNameToken(input.author) : "";
  let best: { doc: OLDoc; score: number } | null = null;
  for (const doc of docs) {
    const docTitle = doc.title ?? "";
    if (!docTitle) continue;
    const candidates = [input.title];
    if (input.originalTitle) candidates.push(input.originalTitle);
    const sim = Math.max(...candidates.map((t) => titleSimilarity(t, docTitle)));
    const included = candidates.some((t) => tokenInclusion(t, docTitle));

    let credible: boolean;
    if (wantedLast.length > 0) {
      const authorOk = (doc.author_name ?? []).some((n) => lastNameToken(n) === wantedLast);
      credible = authorOk && (sim >= 0.6 || included);
    } else {
      credible = sim >= 0.75 || included;
    }
    if (!credible) continue;

    if (
      best === null ||
      sim > best.score ||
      (sim === best.score && (doc.edition_count ?? 0) > (best.doc.edition_count ?? 0))
    ) {
      best = { doc, score: sim };
    }
  }
  return best?.doc ?? null;
}

function toRef(doc: OLDoc): OpenLibraryRef {
  return {
    workKey: doc.key,
    coverId: typeof doc.cover_i === "number" ? doc.cover_i : null,
    olTitle: doc.title ?? "",
  };
}

/**
 * Résolution d'une entrée : recherche sur originalTitle + auteur s'il existe,
 * sinon title + auteur ; repli sur l'autre titre si zéro résultat. Aucun
 * candidat crédible : null. Erreur réseau ou HTTP : OLError remontée.
 */
export async function resolveEntry(input: MatchInput): Promise<OpenLibraryRef | null> {
  const primary = input.originalTitle?.trim() ? input.originalTitle.trim() : input.title;
  const secondary = primary === input.title ? input.originalTitle?.trim() || null : input.title;
  let docs = await searchOpenLibrary(primary, input.author);
  if (docs.length === 0 && secondary && secondary !== primary) {
    docs = await searchOpenLibrary(secondary, input.author);
  }
  const doc = pickCredible(input, docs);
  return doc ? toRef(doc) : null;
}

export interface ResolveOutcome {
  ref: OpenLibraryRef | null;
  error: OLError | null;
}

/**
 * Résolution en série de vagues : 3 recherches en parallèle maximum,
 * 150 ms de pause entre les vagues (SPEC §7.1).
 * `lenient` : une erreur devient un résultat nul (import) au lieu
 * d'interrompre tout le lot (recommandations).
 */
export async function resolveMany(
  inputs: MatchInput[],
  options: { lenient: boolean; onProgress?: (done: number, total: number) => void },
): Promise<ResolveOutcome[]> {
  const out: ResolveOutcome[] = [];
  for (let i = 0; i < inputs.length; i += WAVE_SIZE) {
    const wave = inputs.slice(i, i + WAVE_SIZE);
    const settled = await Promise.all(
      wave.map(async (input): Promise<ResolveOutcome> => {
        try {
          return { ref: await resolveEntry(input), error: null };
        } catch (e) {
          const err = e instanceof OLError ? e : new OLError("network", String(e));
          if (options.lenient) return { ref: null, error: err };
          throw err;
        }
      }),
    );
    out.push(...settled);
    options.onProgress?.(Math.min(i + WAVE_SIZE, inputs.length), inputs.length);
    if (i + WAVE_SIZE < inputs.length) await sleep(WAVE_PAUSE_MS);
  }
  return out;
}

/** URL d'une couverture (SPEC §7.1). */
export function coverUrl(coverId: number, size: "M" | "L"): string {
  return `https://covers.openlibrary.org/b/id/${coverId}-${size}.jpg`;
}

/** Lien externe vers la fiche Open Library. */
export function olWorkUrl(workKey: string): string {
  return `https://openlibrary.org${workKey}`;
}
