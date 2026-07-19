/** Libellés partagés de l'interface et messages d'erreur normalisés. */

import type { Audacity, BookStatus, RecoStatus, Verdict } from "./schema";
import type { FailureCode } from "../state/store";

export const STATUS_LABELS: Record<BookStatus, string> = {
  to_read: "À lire",
  reading: "En cours",
  finished: "Lu",
};

export const VERDICT_LABELS: Record<Verdict, string> = {
  loved: "Aimé",
  disliked: "Pas aimé",
  abandoned: "Abandonné",
};

export const AUDACITY_LABELS: Record<Audacity, string> = {
  safe: "Valeur sûre",
  balanced: "Équilibré",
  bold: "Sors-moi de ma zone",
};

export const RECO_FATE_LABELS: Record<RecoStatus, string> = {
  active: "ignoré",
  archived: "ignoré",
  rejected: "rejeté",
  added: "ajouté",
};

/** Date courte : « 3 mars ». */
export function formatDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" });
}

/** Date complète : « 3 mars 2026 ». */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

export interface FailureDisplay {
  message: string;
  retryable: boolean;
}

/** Messages d'erreur normalisés (SPEC §9). `null` : rien à afficher. */
export function failureDisplay(code: FailureCode): FailureDisplay | null {
  switch (code) {
    case "timeout":
    case "upstream":
      return { message: "L'IA n'a pas répondu. Ce n'est pas toi, c'est elle. Réessaie.", retryable: true };
    case "bad_json":
      return { message: "L'IA a répondu de travers, deux fois. Réessaie.", retryable: true };
    case "lean":
      return {
        message: "Génération maigre : peu de titres ont passé la vérification. Réessaie.",
        retryable: true,
      };
    case "ol_unreachable":
      return {
        message: "Open Library ne répond pas. Rien de non vérifié ne sera affiché. Réessaie.",
        retryable: true,
      };
    case "rate_limited":
      return { message: "L'IA sature. Souffle une minute, elle aussi.", retryable: false };
    case "auth":
      return {
        message: "La clé API ne répond plus. Vérifie la configuration côté Netlify.",
        retryable: false,
      };
    case "offline":
      return {
        message: "Hors ligne. Tes livres restent là, l'IA reviendra avec le réseau.",
        retryable: false,
      };
    case "bad_request":
      return { message: "Requête refusée par la fonction. Recharge la page et réessaie.", retryable: false };
    case "guard":
      return null;
  }
}
