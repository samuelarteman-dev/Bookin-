import { SCHEMA_VERSION } from "./schema";

/**
 * Chaîne de migrations pures (SPEC §3.3).
 * `migrations[v]` transforme des données de version v en version v+1.
 */
export const migrations: Record<number, (data: unknown) => unknown> = {
  /* v1 -> v2 : fils de conversation par recommandation + cache des réponses. */
  1: (data) => {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return data;
    const d = data as Record<string, unknown>;
    return { ...d, threads: d.threads ?? {}, chatCache: d.chatCache ?? {} };
  },
  /* v2 -> v3 : personnalisation à quatre axes ; les axes nouveaux partent au
   * neutre, sur les préférences comme sur les lots déjà générés (les défauts
   * Zod couvrent les lots ; on complète les préférences explicitement). */
  2: (data) => {
    if (typeof data !== "object" || data === null || Array.isArray(data)) return data;
    const d = data as Record<string, unknown>;
    const prefs =
      typeof d.prefs === "object" && d.prefs !== null && !Array.isArray(d.prefs)
        ? (d.prefs as Record<string, unknown>)
        : {};
    return {
      ...d,
      prefs: { density: "any", pace: "any", length: "any", ...prefs },
    };
  },
};

export class FutureVersionError extends Error {
  constructor() {
    super("Cet export vient d'une version plus récente de Bookiné.");
    this.name = "FutureVersionError";
  }
}

/** Applique la chaîne de migrations depuis `fromVersion` jusqu'à SCHEMA_VERSION. */
export function migrate(data: unknown, fromVersion: number): unknown {
  if (fromVersion > SCHEMA_VERSION) {
    throw new FutureVersionError();
  }
  let out = data;
  for (let v = fromVersion; v < SCHEMA_VERSION; v++) {
    const step = migrations[v];
    if (step) out = step(out);
  }
  return out;
}
