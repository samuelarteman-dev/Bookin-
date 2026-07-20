import { SCHEMA_VERSION } from "./schema";

/**
 * Chaîne de migrations pures (SPEC §3.3).
 * `migrations[v]` transforme des données de version v en version v+1.
 * Le schéma actuel est la version 1 : la chaîne est vide, prête à grandir.
 */
export const migrations: Record<number, (data: unknown) => unknown> = {};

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
