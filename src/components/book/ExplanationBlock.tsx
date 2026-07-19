import { useAppState } from "../../state/store";
import { explanationCacheKey } from "../../lib/selectors";
import { Ornament } from "../ui/Ornament";

interface ExplanationBlockProps {
  workKey: string;
}

/**
 * L'explication s'affiche si une entrée de cache existe pour ce workKey
 * (livre venu d'une reco). Aucune génération depuis la fiche (SPEC §4.2).
 */
export function ExplanationBlock({ workKey }: ExplanationBlockProps) {
  const { cache, profile, library } = useAppState();
  const currentKey = explanationCacheKey(workKey, profile, library);
  const entry =
    cache[currentKey] ??
    Object.entries(cache).find(([key]) => key.startsWith(`${workKey}|`))?.[1] ??
    null;

  if (!entry) return null;

  return (
    <section aria-label="Note de marge" className="flex flex-col gap-2 border border-ink-faint p-4">
      <h2 className="overline m-0">La note de marge de l'IA</h2>
      <p className="m-0 prose-measure text-[0.95rem]">{entry.text}</p>
      <Ornament variant="fleuron" className="w-24 h-4 text-ink-faint" />
    </section>
  );
}
