/**
 * Client de la fonction /api/claude (SPEC §6).
 * Timeout 12 s, verrou single-flight par action, un seul retry automatique
 * ciblé sur bad_json avec retryHint, erreurs typées remontées au store.
 */

export type ClaudeAction = "parse_import" | "recommend" | "explain" | "profile" | "chat";

export type ClaudeErrorCode =
  | "offline"
  | "timeout"
  | "rate_limited"
  | "auth"
  | "upstream"
  | "bad_json"
  | "bad_request"
  | "truncated";

export class ClaudeError extends Error {
  code: ClaudeErrorCode;
  constructor(code: ClaudeErrorCode, message?: string) {
    super(message ?? code);
    this.name = "ClaudeError";
    this.code = code;
  }
}

/* Formes de réponse par action (contrats de SPEC §5). */

export interface ParseImportResult {
  items: { title: string; author: string | null }[];
}

export interface RecommendResult {
  recommendations: { title: string; author: string; originalTitle: string | null }[];
}

export interface ExplainResult {
  explanation: string;
}

export interface ProfileResult {
  profile: string;
}

export interface ChatResult {
  answer: string;
}

const CLIENT_TIMEOUT_MS = 12_000;
const KNOWN_CODES: ClaudeErrorCode[] = [
  "timeout",
  "rate_limited",
  "auth",
  "upstream",
  "bad_json",
  "bad_request",
  "truncated",
];

const inflight = new Set<ClaudeAction>();

/** Verrou single-flight : un appel en cours interdit d'en lancer un second. */
export function isActionInFlight(action: ClaudeAction): boolean {
  return inflight.has(action);
}

export async function callClaude<T>(action: ClaudeAction, payload: unknown): Promise<T> {
  if (inflight.has(action)) {
    throw new ClaudeError("bad_request", "Un appel est déjà en cours pour cette action.");
  }
  inflight.add(action);
  try {
    try {
      return await callOnce<T>(action, payload, false);
    } catch (e) {
      if (e instanceof ClaudeError && e.code === "bad_json") {
        return await callOnce<T>(action, payload, true);
      }
      throw e;
    }
  } finally {
    inflight.delete(action);
  }
}

async function callOnce<T>(action: ClaudeAction, payload: unknown, retryHint: boolean): Promise<T> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    throw new ClaudeError("offline");
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), CLIENT_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch("/api/claude", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(retryHint ? { action, payload, retryHint: true } : { action, payload }),
      signal: ctrl.signal,
    });
  } catch {
    if (ctrl.signal.aborted) throw new ClaudeError("timeout");
    throw new ClaudeError("offline");
  } finally {
    clearTimeout(timer);
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    throw new ClaudeError("upstream", "Réponse illisible de la fonction.");
  }
  const parsed = body as {
    ok?: boolean;
    data?: unknown;
    error?: { code?: string; message?: string };
  };
  if (parsed && parsed.ok === true) {
    return parsed.data as T;
  }
  const code = parsed?.error?.code;
  const finalCode = KNOWN_CODES.includes(code as ClaudeErrorCode)
    ? (code as ClaudeErrorCode)
    : "upstream";
  throw new ClaudeError(finalCode, parsed?.error?.message);
}
