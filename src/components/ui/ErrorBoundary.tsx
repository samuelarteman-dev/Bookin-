import { Component, type ErrorInfo, type ReactNode } from "react";
import type { ExportFile } from "../../lib/schema";
import {
  cacheSchema,
  defaultMeta,
  defaultRecs,
  feedSchema,
  librarySchema,
  metaSchema,
  prefsSchema,
  profileSchema,
  recsSchema,
  rejectsSchema,
  SCHEMA_VERSION,
  threadsSchema,
} from "../../lib/schema";
import { KEYS, readKey } from "../../lib/storage";

/** Téléchargement d'un fichier JSON côté navigateur. */
export function downloadJson(filename: string, payload: unknown): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportFileName(): string {
  return `bookine-export-${new Date().toISOString().slice(0, 10)}.json`;
}

/** Export de secours : lit directement le localStorage, sans passer par le store. */
function rescueExport(): void {
  const file: ExportFile = {
    app: "margin",
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      meta: readKey(KEYS.meta, metaSchema, defaultMeta),
      library: readKey(KEYS.library, librarySchema, () => []),
      profile: readKey(KEYS.profile, profileSchema, () => null),
      recs: readKey(KEYS.recs, recsSchema, defaultRecs),
      feed: readKey(KEYS.feed, feedSchema, () => []),
      rejects: readKey(KEYS.rejects, rejectsSchema, () => []),
      prefs: readKey(KEYS.prefs, prefsSchema, () => ({ audacity: "balanced" })),
      cache: readKey(KEYS.cache, cacheSchema, () => ({})),
      threads: readKey(KEYS.threads, threadsSchema, () => ({})),
      chatCache: readKey(KEYS.chatCache, cacheSchema, () => ({})),
    },
  };
  downloadJson(exportFileName(), file);
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  broken: boolean;
}

/**
 * Dernier recours (SPEC §9.2) : aucune erreur non capturée ne produit
 * d'écran blanc. Page de repli typographiée + export de secours.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { broken: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { broken: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.warn("Bookiné : erreur capturée par la frontière racine.", error, info);
  }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="min-h-dvh bg-paper text-ink flex items-center justify-center p-6">
        <div className="max-w-md w-full border border-ink p-6 flex flex-col gap-4">
          <p className="overline m-0">Bookiné</p>
          <h1 className="font-serif text-2xl m-0">Quelque chose s'est cassé.</h1>
          <p className="m-0 leading-relaxed">
            Tes données sont intactes. Recharge la page. Si tu veux ceinture et bretelles,
            exporte d'abord ta bibliothèque.
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Recharger la page
            </button>
            <button type="button" className="btn" onClick={rescueExport}>
              Exporter mes données
            </button>
          </div>
        </div>
      </main>
    );
  }
}
