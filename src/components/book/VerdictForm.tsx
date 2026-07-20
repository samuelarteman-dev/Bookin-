import { useState } from "react";
import type { Book, BookStatus, Verdict } from "../../lib/schema";
import { STATUS_LABELS, VERDICT_LABELS } from "../../lib/labels";
import { useActions } from "../../state/store";
import { VerdictIcon } from "../ui/VerdictIcon";

interface VerdictFormProps {
  book: Book;
}

/** Verdict éditable à tout moment ; toute édition de goût incrémente signalSeq (SPEC §4.2). */
export function VerdictForm({ book }: VerdictFormProps) {
  const actions = useActions();
  const [status, setStatus] = useState<BookStatus>(book.status);
  const [verdict, setVerdict] = useState<Verdict>(book.verdict ?? "loved");
  const [abandonedAt, setAbandonedAt] = useState(book.abandonedAt ?? "");
  const [note, setNote] = useState(book.verdictNote ?? "");
  const [saved, setSaved] = useState(false);

  const save = () => {
    actions.updateBook(book.id, {
      status,
      verdict: status === "finished" ? verdict : null,
      abandonedAt:
        status === "finished" && verdict === "abandoned" ? abandonedAt.trim() || null : null,
      verdictNote: note.trim() || null,
    });
    setSaved(true);
    window.setTimeout(() => setSaved(false), 4000);
  };

  return (
    <section aria-label="Statut et verdict" className="flex flex-col gap-3 border border-ink-faint p-4">
      <h2 className="overline m-0">Ta lecture</h2>

      <div role="group" aria-label="Statut" className="flex flex-wrap gap-1.5">
        {(["to_read", "reading", "finished"] as BookStatus[]).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={status === s}
            onClick={() => setStatus(s)}
            className={`min-h-[44px] px-3 border text-sm font-semibold ${
              status === s
                ? "border-ink bg-ink text-paper"
                : "border-ink-faint text-ink-soft hover:bg-gold-pale"
            }`}
          >
            {STATUS_LABELS[s]}
          </button>
        ))}
      </div>

      {status === "finished" ? (
        <>
          <div role="group" aria-label="Verdict" className="flex flex-wrap gap-1.5">
            {(["loved", "disliked", "abandoned"] as Verdict[]).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={verdict === v}
                aria-label={VERDICT_LABELS[v]}
                title={VERDICT_LABELS[v]}
                onClick={() => setVerdict(v)}
                className={`min-w-[52px] min-h-[44px] flex items-center justify-center border transition-colors duration-150 ${
                  verdict === v
                    ? "border-ink bg-ink text-paper"
                    : "border-ink-faint text-ink-soft hover:bg-gold-pale"
                }`}
              >
                <VerdictIcon verdict={v} size={20} />
              </button>
            ))}
          </div>

          {verdict === "abandoned" ? (
            <label className="flex flex-col gap-1 text-sm font-semibold">
              Abandonné où ?
              <input
                className="field"
                value={abandonedAt}
                onChange={(e) => setAbandonedAt(e.target.value)}
                placeholder="page 120, 35 %…"
              />
            </label>
          ) : null}

          <label className="flex flex-col gap-1 text-sm font-semibold">
            Pourquoi ? L'IA lit cette note.
            <textarea
              className="field min-h-24"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="ce qui t'a marqué, agacé, tenu en haleine…"
            />
          </label>
        </>
      ) : null}

      <div className="flex items-center gap-3">
        <button type="button" className="btn btn-primary" onClick={save}>
          Enregistrer
        </button>
        {saved ? (
          <span role="status" className="text-sm text-ink-soft">
            Noté.
          </span>
        ) : null}
      </div>
    </section>
  );
}
