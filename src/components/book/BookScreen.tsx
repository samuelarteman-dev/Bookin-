import { Link, useParams } from "react-router-dom";
import { useAppState } from "../../state/store";
import { olWorkUrl } from "../../lib/openLibrary";
import { formatDate } from "../../lib/labels";
import { usePageTitle } from "../../lib/usePageTitle";
import type { BookOrigin } from "../../lib/schema";
import { Cover } from "../ui/Cover";
import { Ornament } from "../ui/Ornament";
import { VerdictForm } from "./VerdictForm";
import { ExplanationBlock } from "./ExplanationBlock";

const ORIGIN_LABELS: Record<BookOrigin, string> = {
  manual: "ajouté à la main",
  import: "venu d'un import",
  recommendation: "venu d'une recommandation",
};

/** Fiche livre : détail, verdict éditable, note, lien Open Library, explication en cache (SPEC §4). */
export function BookScreen() {
  const { id } = useParams<{ id: string }>();
  const { library } = useAppState();
  const book = library.find((b) => b.id === id);
  usePageTitle(book ? book.title : "Livre introuvable");

  if (!book) {
    return (
      <div className="pt-10 text-center flex flex-col items-center gap-4">
        <p className="m-0 prose-measure">Ce livre n'existe pas, ou n'existe plus.</p>
        <Link to="/" className="btn">
          Retour à la bibliothèque
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4 pt-4">
      <nav aria-label="Fil d'Ariane">
        <Link
          to="/"
          className="inline-flex items-center min-h-[44px] text-sm text-ink-soft underline underline-offset-4"
        >
          ← Bibliothèque
        </Link>
      </nav>

      <header className="flex gap-4 items-start">
        <Cover coverId={book.ol?.coverId ?? null} title={book.title} size="L" className="max-sm:w-28 max-sm:h-[168px]" />
        <div className="flex flex-col gap-2 min-w-0">
          <h1 className="font-serif italic text-2xl leading-snug m-0">{book.title}</h1>
          {book.author ? <p className="m-0 text-ink-soft">{book.author}</p> : null}
          <Ornament variant="rule" className="w-24 h-2 text-ink-faint" />
          <p className="m-0 text-sm text-ink-soft">
            {ORIGIN_LABELS[book.origin]}
            {book.addedAt ? ` le ${formatDate(book.addedAt)}` : ""}
          </p>
          {book.verdict === "abandoned" && book.abandonedAt ? (
            <p className="m-0 text-sm text-madder">Abandonné : {book.abandonedAt}</p>
          ) : null}
          {book.ol ? (
            <a
              href={olWorkUrl(book.ol.workKey)}
              target="_blank"
              rel="noopener"
              className="inline-flex items-center min-h-[44px] text-sm underline underline-offset-4"
            >
              Voir sur Open Library
            </a>
          ) : (
            <p className="m-0 text-sm text-ink-soft">Sans correspondance Open Library.</p>
          )}
        </div>
      </header>

      <VerdictForm key={book.id} book={book} />

      {book.ol ? <ExplanationBlock workKey={book.ol.workKey} /> : null}
    </div>
  );
}
