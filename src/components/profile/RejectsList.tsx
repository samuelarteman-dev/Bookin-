import { useActions, useAppState } from "../../state/store";
import { formatDate } from "../../lib/labels";

/** Liste des rejetés avec réhabilitation (SPEC §8.4). */
export function RejectsList() {
  const { rejects } = useAppState();
  const actions = useActions();

  return (
    <section aria-label="Livres rejetés" className="flex flex-col gap-3">
      <h2 className="font-serif text-xl m-0">Rejetés</h2>
      {rejects.length === 0 ? (
        <p className="m-0 text-sm text-ink-soft">Aucun livre rejeté. L'IA n'a pas encore fauté.</p>
      ) : (
        <>
          <p className="m-0 text-sm text-ink-soft max-w-prose">
            Réhabiliter rend le livre proposable à nouveau ; il ne réintègre pas la liste courante,
            et le fil garde la trace du rejet passé.
          </p>
          <ul className="m-0 p-0 list-none flex flex-col gap-2">
            {rejects.map((r) => (
              <li
                key={r.workKey}
                className="border border-ink-faint p-3 flex items-start justify-between gap-3 flex-wrap"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <span className="font-serif italic">{r.title}</span>
                  <span className="text-sm text-ink-soft">{r.author}</span>
                  {r.reason ? <span className="text-sm">« {r.reason} »</span> : null}
                  <span className="text-xs text-ink-soft">
                    rejeté le {formatDate(r.rejectedAt)}
                  </span>
                </div>
                <button type="button" className="btn" onClick={() => actions.rehabilitate(r.workKey)}>
                  Réhabiliter
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
