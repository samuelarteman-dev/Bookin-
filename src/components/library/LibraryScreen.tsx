import { useEffect, useRef, useState } from "react";
import { useActions, useAppState } from "../../state/store";
import { norm } from "../../lib/normalize";
import { usePageTitle } from "../../lib/usePageTitle";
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
  usePageTitle("Bibliothèque");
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
  const [query, setQuery] = useState("");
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

  const showSearch = library.length > 20;
  const q = norm(query.trim());
  const filtered = library.filter((b) => {
    if (status !== "all" && b.status !== status) return false;
    if (verdict !== "all" && b.verdict !== verdict) return false;
    if (showSearch && q && !norm(`${b.title} ${b.author}`).includes(q)) return false;
    return true;
  });

  const resetFilters = () => {
    setStatus("all");
    setVerdict("all");
    setQuery("");
  };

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
    <div className="flex flex-col gap-4">
      <header className="pt-4 text-center flex flex-col items-center gap-1">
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
        <div className="flex flex-col gap-2">
          {showSearch ? (
            <input
              type="search"
              className="field"
              aria-label="Chercher dans ta bibliothèque"
              placeholder="Un titre, un auteur…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          ) : null}
          <Filters status={status} verdict={verdict} onStatus={setStatus} onVerdict={setVerdict} />
        </div>
      ) : null}

      {library.length === 0 ? (
        <div className="text-center flex flex-col items-center gap-3 py-8">
          <Ornament variant="fleuron" className="w-24 h-4 text-ink-faint" />
          <p className="m-0 prose-measure">
            Ta bibliothèque est vide. Ajoute un livre ou colle ta liste, on ne juge pas le retard.
          </p>
          <button type="button" className="btn btn-primary" onClick={() => setAddOpen(true)}>
            Ajouter mon premier livre
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="text-center flex flex-col items-center gap-3 py-6">
          <p className="m-0 text-sm text-ink-soft">Rien ne correspond à cette recherche.</p>
          <button type="button" className="btn" onClick={resetFilters}>
            Tout réafficher
          </button>
        </div>
      ) : (
        <ul
          className="m-0 p-0 list-none grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3"
          aria-label="Livres de ta bibliothèque"
        >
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
