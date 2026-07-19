import type { RecoBatch } from "../../lib/schema";
import { useActions } from "../../state/store";
import { Ornament } from "../ui/Ornament";
import { RecoCard } from "./RecoCard";

interface ContextualBlockProps {
  batch: RecoBatch;
}

/** Bloc contextuel distinct sous la liste principale, avec l'envie en titre (SPEC §8.6). */
export function ContextualBlock({ batch }: ContextualBlockProps) {
  const actions = useActions();
  const visible = batch.items.filter((r) => r.status === "active" || r.status === "added");

  return (
    <section aria-label="Recommandations pour ton envie" className="flex flex-col gap-3">
      <Ornament variant="fleuron" className="w-32 h-4 text-ink self-center" />
      <header className="flex items-start justify-between gap-2">
        <h3 className="font-serif text-xl m-0">Envie : « {batch.context ?? ""} »</h3>
        <button type="button" className="btn" onClick={() => actions.closeContextual()}>
          Fermer
        </button>
      </header>
      {visible.length === 0 ? (
        <p className="m-0 text-sm text-ink-soft">Tout est traité. Lance une nouvelle envie quand tu veux.</p>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col gap-2">
          {visible.map((r) => (
            <RecoCard key={r.id} kind="contextual" reco={r} />
          ))}
        </ul>
      )}
    </section>
  );
}
