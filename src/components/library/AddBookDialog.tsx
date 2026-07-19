import { useEffect, useRef, useState } from "react";
import type { BookStatus, OpenLibraryRef, Verdict } from "../../lib/schema";
import { searchOpenLibrary, OLError, type OLDoc } from "../../lib/openLibrary";
import { STATUS_LABELS, VERDICT_LABELS } from "../../lib/labels";
import { useActions, useAppState } from "../../state/store";
import { Cover } from "../ui/Cover";
import { Ornament } from "../ui/Ornament";
import { Spinner } from "../ui/Spinner";
import { ErrorNotice } from "../ui/ErrorNotice";

interface AddBookDialogProps {
  open: boolean;
  onClose: () => void;
}

function docToRef(doc: OLDoc): OpenLibraryRef {
  return {
    workKey: doc.key,
    coverId: typeof doc.cover_i === "number" ? doc.cover_i : null,
    olTitle: doc.title ?? "",
  };
}

/** Ajout manuel : titre + auteur, recherche OL immédiate, choix parmi 5 candidats (SPEC §4.2). */
export function AddBookDialog({ open, onClose }: AddBookDialogProps) {
  const { online } = useAppState();
  const actions = useActions();
  const ref = useRef<HTMLDialogElement>(null);

  const [title, setTitle] = useState("");
  const [author, setAuthor] = useState("");
  const [candidates, setCandidates] = useState<OLDoc[] | null>(null);
  const [chosen, setChosen] = useState<number | "none">("none");
  const [searching, setSearching] = useState(false);
  const [searchFailed, setSearchFailed] = useState(false);
  const [status, setStatus] = useState<BookStatus>("to_read");
  const [verdict, setVerdict] = useState<Verdict>("loved");
  const [abandonedAt, setAbandonedAt] = useState("");
  const [duplicate, setDuplicate] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const reset = () => {
    setTitle("");
    setAuthor("");
    setCandidates(null);
    setChosen("none");
    setSearching(false);
    setSearchFailed(false);
    setStatus("to_read");
    setVerdict("loved");
    setAbandonedAt("");
    setDuplicate(false);
  };

  const close = () => {
    reset();
    onClose();
  };

  const search = async () => {
    if (!title.trim() || searching) return;
    setSearching(true);
    setSearchFailed(false);
    setCandidates(null);
    setChosen("none");
    try {
      const docs = await searchOpenLibrary(title.trim(), author.trim() || null);
      actions.noteOnline(true);
      setCandidates(docs.slice(0, 5));
      setChosen(docs.length > 0 ? 0 : "none");
    } catch (e) {
      if (e instanceof OLError && e.kind === "network") actions.noteOnline(false);
      setSearchFailed(true);
      setCandidates(null);
    } finally {
      setSearching(false);
    }
  };

  const save = () => {
    if (!title.trim()) return;
    const olRef =
      candidates !== null && chosen !== "none" && candidates[chosen]
        ? docToRef(candidates[chosen])
        : null;
    const result = actions.addBookManual({
      title: title.trim(),
      author: author.trim(),
      ol: olRef,
      status,
      verdict: status === "finished" ? verdict : null,
      abandonedAt: status === "finished" && verdict === "abandoned" ? abandonedAt.trim() || null : null,
    });
    if (!result.ok) {
      setDuplicate(true);
      return;
    }
    close();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="add-book-title"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="p-5 flex flex-col gap-4 max-h-[85dvh] overflow-y-auto">
        <header>
          <h2 id="add-book-title" className="font-serif text-xl m-0">
            Ajouter un livre
          </h2>
          <Ornament variant="rule" className="w-full h-2 text-ink-faint mt-2" />
        </header>

        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Titre
            <input
              className="field"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDuplicate(false);
              }}
              placeholder="Le Comte de Monte-Cristo"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm font-semibold">
            Auteur ou autrice
            <input
              className="field"
              value={author}
              onChange={(e) => {
                setAuthor(e.target.value);
                setDuplicate(false);
              }}
              placeholder="Alexandre Dumas"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn"
              onClick={() => {
                void search();
              }}
              disabled={!title.trim() || searching || !online}
            >
              Chercher sur Open Library
            </button>
            {!online ? <span className="text-sm text-ink-soft">hors ligne</span> : null}
            {searching ? <Spinner label="Recherche en cours." /> : null}
          </div>
        </div>

        {searchFailed ? (
          <ErrorNotice message="Open Library ne répond pas. Tu peux enregistrer sans correspondance." />
        ) : null}

        {candidates !== null ? (
          <fieldset className="border border-ink-faint p-3 m-0">
            <legend className="overline px-1">Correspondances</legend>
            {candidates.length === 0 ? (
              <p className="m-0 text-sm text-ink-soft">
                Aucun résultat. Vérifie l'orthographe ou enregistre sans correspondance.
              </p>
            ) : (
              <ul className="m-0 p-0 list-none flex flex-col gap-2">
                {candidates.map((doc, i) => (
                  <li key={doc.key}>
                    <label className="flex items-center gap-3 p-2 border border-ink-faint hover:bg-gold-pale cursor-pointer">
                      <input
                        type="radio"
                        name="ol-candidate"
                        className="w-5 h-5 accent-ink shrink-0"
                        checked={chosen === i}
                        onChange={() => setChosen(i)}
                      />
                      <Cover
                        coverId={typeof doc.cover_i === "number" ? doc.cover_i : null}
                        title={doc.title ?? ""}
                        size="M"
                      />
                      <span className="flex flex-col min-w-0 text-sm">
                        <span className="font-serif italic">{doc.title}</span>
                        <span className="text-ink-soft">
                          {(doc.author_name ?? []).slice(0, 2).join(", ")}
                          {doc.first_publish_year ? ` · ${doc.first_publish_year}` : ""}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
                <li>
                  <label className="flex items-center gap-3 p-2 border border-ink-faint hover:bg-gold-pale cursor-pointer min-h-[44px]">
                    <input
                      type="radio"
                      name="ol-candidate"
                      className="w-5 h-5 accent-ink shrink-0"
                      checked={chosen === "none"}
                      onChange={() => setChosen("none")}
                    />
                    <span className="text-sm">Enregistrer sans correspondance</span>
                  </label>
                </li>
              </ul>
            )}
          </fieldset>
        ) : null}

        <div className="flex flex-col gap-3">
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
            <div role="group" aria-label="Verdict" className="flex flex-wrap gap-1.5">
              {(["loved", "disliked", "abandoned"] as Verdict[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  aria-pressed={verdict === v}
                  onClick={() => setVerdict(v)}
                  className={`min-h-[44px] px-3 border text-sm font-semibold ${
                    verdict === v
                      ? "border-ink bg-ink text-paper"
                      : "border-ink-faint text-ink-soft hover:bg-gold-pale"
                  }`}
                >
                  {VERDICT_LABELS[v]}
                </button>
              ))}
            </div>
          ) : null}

          {status === "finished" && verdict === "abandoned" ? (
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
        </div>

        {duplicate ? <ErrorNotice message="Déjà dans ta bibliothèque." /> : null}

        <footer className="flex flex-wrap gap-2 justify-end">
          <button type="button" className="btn" onClick={close}>
            Annuler
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!title.trim()}>
            Enregistrer
          </button>
        </footer>
      </div>
    </dialog>
  );
}
