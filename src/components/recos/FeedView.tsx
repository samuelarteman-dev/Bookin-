import { useAppState } from "../../state/store";
import { AUDACITY_LABELS, formatDate, formatDay, RECO_FATE_LABELS } from "../../lib/labels";
import type { RecoBatch } from "../../lib/schema";
import { Ornament } from "../ui/Ornament";

/** Motif d'un lot archivé : « Équilibré · portrait du 3 mars » ou « Envie : “…” ». */
function batchMotive(batch: RecoBatch, profileFingerprint: string | null, profileDate: string | null): string {
  if (batch.kind === "contextual") {
    return `Envie : « ${batch.context ?? ""} »`;
  }
  const audacity = AUDACITY_LABELS[batch.audacity];
  if (!batch.profileFingerprint) return `${audacity} · sans portrait`;
  if (profileFingerprint && batch.profileFingerprint === profileFingerprint && profileDate) {
    return `${audacity} · portrait du ${formatDay(profileDate)}`;
  }
  return `${audacity} · portrait antérieur`;
}

/** Fil : vue chronologique des lots archivés, avec le sort de chaque titre (SPEC §4.2). */
export function FeedView({ onGoToday }: { onGoToday?: () => void }) {
  const { feed, profile } = useAppState();

  if (feed.length === 0) {
    return (
      <div className="text-center flex flex-col items-center gap-3 py-8">
        <Ornament variant="fleuron" className="w-24 h-4 text-ink-faint" />
        <p className="m-0 prose-measure">
          Le fil est vide. Chaque liste régénérée viendra s'archiver ici, avec le sort de chaque titre.
        </p>
        {onGoToday ? (
          <button type="button" className="btn" onClick={onGoToday}>
            Voir la liste du jour
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <ul className="m-0 p-0 list-none flex flex-col gap-3" aria-label="Lots archivés">
      {feed.map((batch) => (
        <li key={batch.id}>
          <article className="card p-3 flex flex-col gap-2">
            <header className="flex flex-col gap-0.5">
              <span className="overline">{formatDate(batch.generatedAt)}</span>
              <span className="text-sm text-ink-soft">
                {batchMotive(batch, profile?.fingerprint ?? null, profile?.generatedAt ?? null)}
              </span>
            </header>
            <ul className="m-0 p-0 list-none flex flex-col gap-1">
              {batch.items.map((item) => (
                <li key={item.id} className="flex items-baseline justify-between gap-2 flex-wrap">
                  <span className="min-w-0">
                    <span className="font-serif italic">{item.title}</span>
                    <span className="text-sm text-ink-soft"> · {item.author}</span>
                  </span>
                  <span
                    className={`text-xs font-semibold ${
                      item.status === "rejected"
                        ? "text-madder"
                        : item.status === "added"
                          ? "text-ink"
                          : "text-ink-soft"
                    }`}
                  >
                    {RECO_FATE_LABELS[item.status]}
                  </span>
                </li>
              ))}
            </ul>
          </article>
        </li>
      ))}
    </ul>
  );
}
