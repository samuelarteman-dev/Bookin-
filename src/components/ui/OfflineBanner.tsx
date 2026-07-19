import { useAppState } from "../../state/store";

/** Bandeau fin en haut d'écran quand le réseau manque (SPEC §10). */
export function OfflineBanner() {
  const { online } = useAppState();
  if (online) return null;
  return (
    <p role="status" className="m-0 bg-ink text-paper text-sm text-center px-3 py-1.5">
      Hors ligne. Tes livres restent là, l'IA reviendra avec le réseau.
    </p>
  );
}
