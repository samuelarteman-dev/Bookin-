import { useMemo, useState } from "react";
import type { BookStatus, Verdict } from "../../lib/schema";
import { resolveEntry, OLError } from "../../lib/openLibrary";
import { titleAuthorKey } from "../../lib/normalize";
import { isDuplicate } from "../../lib/selectors";
import { STATUS_LABELS } from "../../lib/labels";
import { useActions, useAppState } from "../../state/store";
import { Ornament } from "../ui/Ornament";
import { ImportRow, type ImportRowFlags } from "./ImportRow";
import type { ImportedRow } from "./ImportPaste";

interface ReviewRow extends ImportedRow {
  checked: boolean;
  verdict: Verdict;
  searching: boolean;
}

interface ImportReviewProps {
  rows: ImportedRow[];
  onDone: (count: number) => void;
  onCancel: () => void;
}

/** Import en vrac, phase de validation : une ligne par item, trois états (SPEC §8.1). */
export function ImportReview({ rows, onDone, onCancel }: ImportReviewProps) {
  const { library, online } = useAppState();
  const actions = useActions();
  const [status, setStatus] = useState<BookStatus>("to_read");
  const [reviewRows, setReviewRows] = useState<ReviewRow[]>(() =>
    rows.map((r) => ({
      ...r,
      checked: r.ol !== null,
      verdict: "loved",
      searching: false,
    })),
  );

  /* Doublons : par workKey ou titre + auteur normalisés, contre la
   * bibliothèque et contre les lignes précédentes de la liste. */
  const flags = useMemo<ImportRowFlags[]>(() => {
    const seenKeys = new Set<string>();
    const seenWorks = new Set<string>();
    return reviewRows.map((row) => {
      const dupLibrary = isDuplicate(library, {
        title: row.title,
        author: row.author,
        workKey: row.ol?.workKey ?? null,
      });
      const taKey = titleAuthorKey(row.title, row.author);
      const dupInternal =
        seenKeys.has(taKey) || (row.ol !== null && seenWorks.has(row.ol.workKey));
      seenKeys.add(taKey);
      if (row.ol) seenWorks.add(row.ol.workKey);
      return { dupLibrary, dupInternal };
    });
  }, [reviewRows, library]);

  const patchRow = (id: string, patch: Partial<ReviewRow>) => {
    setReviewRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const research = async (id: string) => {
    const row = reviewRows.find((r) => r.id === id);
    if (!row || row.searching) return;
    patchRow(id, { searching: true });
    try {
      const ref = await resolveEntry({ title: row.title, author: row.author || null });
      actions.noteOnline(true);
      patchRow(id, { searching: false, ol: ref });
    } catch (e) {
      if (e instanceof OLError && e.kind === "network") actions.noteOnline(false);
      patchRow(id, { searching: false });
    }
  };

  const selected = reviewRows.filter(
    (r, i) => r.checked && !flags[i].dupLibrary && !flags[i].dupInternal && r.title.trim(),
  );

  const save = () => {
    const count = actions.importBooks(
      selected.map((r) => ({
        title: r.title,
        author: r.author,
        ol: r.ol,
        verdict: status === "finished" ? r.verdict : null,
      })),
      status,
    );
    onDone(count);
  };

  return (
    <section aria-label="Validation de l'import" className="flex flex-col gap-4">
      <header>
        <p className="overline m-0">Import en vrac</p>
        <h2 className="font-serif text-2xl m-0 mt-1">Vérifie avant d'enregistrer</h2>
        <Ornament variant="rule" className="w-full h-2 text-ink-faint mt-2" />
      </header>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">Statut du lot :</span>
        <div role="group" aria-label="Statut du lot" className="flex flex-wrap gap-1.5">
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
      </div>

      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {reviewRows.map((row, i) => (
          <ImportRow
            key={row.id}
            title={row.title}
            author={row.author}
            identified={row.ol !== null}
            coverId={row.ol?.coverId ?? null}
            checked={row.checked}
            verdict={row.verdict}
            showVerdict={status === "finished"}
            searching={row.searching}
            flags={flags[i]}
            online={online}
            onToggle={(checked) => patchRow(row.id, { checked })}
            onTitle={(title) => patchRow(row.id, { title })}
            onAuthor={(author) => patchRow(row.id, { author })}
            onVerdict={(verdict) => patchRow(row.id, { verdict })}
            onResearch={() => {
              void research(row.id);
            }}
          />
        ))}
      </ul>

      <div className="flex flex-wrap gap-2 items-center">
        <button type="button" className="btn btn-primary" disabled={selected.length === 0} onClick={save}>
          {selected.length <= 1
            ? `Enregistrer ${selected.length} livre`
            : `Enregistrer ${selected.length} livres`}
        </button>
        <button type="button" className="btn" onClick={onCancel}>
          Abandonner
        </button>
      </div>
    </section>
  );
}
