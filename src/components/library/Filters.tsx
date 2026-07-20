import type { BookStatus, Verdict } from "../../lib/schema";
import { STATUS_LABELS, VERDICT_LABELS } from "../../lib/labels";

export type StatusFilter = BookStatus | "all";
export type VerdictFilter = Verdict | "all";

interface FiltersProps {
  status: StatusFilter;
  verdict: VerdictFilter;
  onStatus: (s: StatusFilter) => void;
  onVerdict: (v: VerdictFilter) => void;
}

function FilterPill({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 min-h-[44px] px-3.5 border rounded-full text-sm font-semibold transition-colors duration-150 ${
        active ? "border-ink bg-ink text-paper" : "border-ink-faint text-ink-soft hover:bg-gold-pale"
      }`}
    >
      {label}
    </button>
  );
}

/** Filtres rapides en pastilles horizontales : par statut, par verdict (SPEC §4). */
export function Filters({ status, verdict, onStatus, onVerdict }: FiltersProps) {
  const statuses: StatusFilter[] = ["all", "to_read", "reading", "finished"];
  const verdicts: VerdictFilter[] = ["all", "loved", "disliked", "abandoned"];
  return (
    <div className="flex flex-col gap-1.5">
      <div
        role="group"
        aria-label="Filtrer par statut"
        className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-0.5"
      >
        {statuses.map((s) => (
          <FilterPill
            key={s}
            active={status === s}
            label={s === "all" ? "Tous" : STATUS_LABELS[s]}
            onClick={() => onStatus(s)}
          />
        ))}
      </div>
      <div
        role="group"
        aria-label="Filtrer par verdict"
        className="flex gap-1.5 overflow-x-auto -mx-4 px-4 pb-0.5"
      >
        {verdicts.map((v) => (
          <FilterPill
            key={v}
            active={verdict === v}
            label={v === "all" ? "Tout verdict" : VERDICT_LABELS[v]}
            onClick={() => onVerdict(v)}
          />
        ))}
      </div>
    </div>
  );
}
