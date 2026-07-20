import { useEffect, useRef, useState } from "react";
import { useActions, useAppState } from "../../state/store";
import type { Book } from "../../lib/schema";
import { Ornament } from "../ui/Ornament";
import { UndoBar } from "../ui/UndoBar";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { BookCard } from "./BookCard";
import { Filters, type StatusFilter, type VerdictFilter } from "./Filters";
import { AddBookDialog } from "./AddBookDialog";
import { ImportPaste, type ImportedRow } from "./ImportPaste";
import { ImportReview } from "./ImportReview";

type View = "list" | "import";

const UNDO_WINDOW_MS = 6000;

/** Bibliothèque (accueil) : livres filtrables, ajout, suppression, import en vrac (SPEC §4). */
export function LibraryScreen() {
  const { library } = useAppState();
  const actions = useActions();
  const [view, setView] = useState<View>("list");
  const [importRows, setImportRows] = useState<ImportedRow[] | null>(null);
  const [status, setStatus] = useState<StatusFilter>("all");
  const [verdict, setVerdict] = useState<VerdictFilter>("all");
  const [addOpen, setAddOpen] = useState(false);
  const [importedNote, setImportedNote] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<Book | null>(null);
  const [pendingUndo, setPendingUndo] = useState<{ book: Book; index: number } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (undoTimer.current) clearTimeout(undoTimer.current);
    },
    [],
  );

  const confirmDelete = () => {
    if (!toDelete) return;
    const removed = actions.deleteBook(toDelete.id);
    setToDelete(null);
    if (!removed) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setPendingUndo(removed);
    undoTimer.current = setTimeout(() => setPendingUndo(null), UNDO_WINDOW_MS);
  };

  const undoDelete = () => {
    if (!pendingUndo) return;
    if (undoTimer.current) clearTimeout(undoTimer.current);
    actions.restoreBook(pendingUndo.book, pendingUndo.index);
    setPendingUndo(null);
  };

  const filtered = library.filter((b) => {
    if (status !== "all" && b.status !== status) return false;
    if (verdict !== "all" && b.verdict !== verdict) return false;
    return true;
  });

  if (view === "import") {
    return (
      <div className="flex flex-col gap-4 pt-6">
        {importRows === null ? (
          <ImportPaste
            onReady={(rows) => setImportRows(rows)}
            onCancel={() => {
              setImportRows(null);
              setView("list");
            }}
          />
        ) : (
          <ImportReview
            rows={importRows}
            onDone={(count) => {
              setImportRows(null);
              setView("list");
              setImportedNote(
                count <= 1
                  ? `${count} livre ajouté à ta bibliothèque.`
                  : `${count} livres ajoutés à ta bibliothèque.`,
              );
            }}
            onCancel={() => {
              setImportRows(null);
              setView("list");
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <header className="pt-6 text-center flex flex-col items-center gap-1.5">
        <p className="overline m-0">Bookiné</p>
        <h1 className="font-serif text-3xl m-0">Bibliothèque</h1>
        <Ornament variant="arc" className="w-60 h-7 text-ink" />
      </header>

      <div className="flex flex-wrap gap-2 justify-center">
        <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
          Ajouter un livre
        </button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setImportedNote(null);
            setView("import");
          }}
        >
          Coller une liste
        </button>
      </div>

      {importedNote ? (
        <p role="status" className="m-0 text-sm text-center border border-gold bg-gold-pale px-3 py-2">
          {importedNote}
        </p>
      ) : null}

      {library.length > 0 ? (
        <Filters status={status} verdict={verdict} onStatus={setStatus} onVerdict={setVerdict} />
      ) : null}

      {library.length === 0 ? (
        <div className="text-center flex flex-col items-center gap-3 py-10">
          <p className="m-0 prose-measure">
            Ta bibliothèque est vide. Ajoute un livre ou colle ta liste, on ne juge pas le retard.
          </p>
          <Ornament variant="cul-de-lampe" className="w-20 h-8 text-ink-faint" />
        </div>
      ) : filtered.length === 0 ? (
        <p className="m-0 text-sm text-ink-soft text-center py-6">
          Rien ne correspond à ces filtres.
        </p>
      ) : (
        <ul className="m-0 p-0 list-none flex flex-col gap-2" aria-label="Livres de ta bibliothèque">
          {filtered.map((b) => (
            <BookCard key={b.id} book={b} onDelete={setToDelete} />
          ))}
        </ul>
      )}

      <AddBookDialog open={addOpen} onClose={() => setAddOpen(false)} />

      <ConfirmDialog
        open={toDelete !== null}
        title="Supprimer ce livre ?"
        confirmLabel="Supprimer"
        danger
        onConfirm={confirmDelete}
        onCancel={() => setToDelete(null)}
      >
        {toDelete ? (
          <p className="m-0">
            « <span className="font-serif italic">{toDelete.title}</span> » va quitter ta
            bibliothèque, verdict et note compris. Tu auras quelques secondes pour changer
            d'avis.
          </p>
        ) : null}
      </ConfirmDialog>

      {pendingUndo ? (
        <UndoBar
          message={`« ${pendingUndo.book.title} » supprimé.`}
          actionLabel="Annuler"
          onAction={undoDelete}
        />
      ) : null}
    </div>
  );
}
