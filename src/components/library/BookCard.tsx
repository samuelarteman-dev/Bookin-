import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";
import type { Book, BookStatus, Verdict } from "../../lib/schema";
import { STATUS_LABELS, VERDICT_LABELS } from "../../lib/labels";
import { Cover } from "../ui/Cover";
import { VerdictIcon } from "../ui/VerdictIcon";

/** Pastille d'état rectangulaire, filet fin. Conservée pour les recos et l'import. */
export function Badge({ children, tone }: { children: string; tone?: "madder" | "gold" }) {
  const toneClass =
    tone === "madder"
      ? "border-madder text-madder"
      : tone === "gold"
        ? "border-gold bg-gold-pale text-ink"
        : "border-ink-faint text-ink-soft";
  return (
    <span
      className={`inline-block border rounded-chip px-1.5 py-0.5 text-xs font-semibold ${toneClass}`}
    >
      {children}
    </span>
  );
}

const STATUS_CHIP: Record<BookStatus, string> = {
  to_read: "border-ink-faint bg-paper text-ink-soft",
  reading: "border-gold bg-gold-pale text-ink",
  finished: "border-ink bg-ink text-paper",
};

export function StatusChip({ status }: { status: BookStatus }) {
  return <span className={`chip ${STATUS_CHIP[status]}`}>{STATUS_LABELS[status]}</span>;
}

const VERDICT_CHIP: Record<Verdict, string> = {
  loved: "border-gold bg-gold-pale text-ink",
  disliked: "border-ink-faint bg-paper-deep text-ink",
  abandoned: "border-madder bg-madder text-paper",
};

export function VerdictChip({ verdict }: { verdict: Verdict }) {
  return (
    <span className={`chip ${VERDICT_CHIP[verdict]}`}>
      <VerdictIcon verdict={verdict} size={12} />
      {VERDICT_LABELS[verdict]}
    </span>
  );
}

interface BookCardProps {
  book: Book;
  onDelete?: (book: Book) => void;
}

/** Carte de bibliothèque : couverture dominante, puces d'état, poubelle accessible. */
export function BookCard({ book, onDelete }: BookCardProps) {
  return (
    <li className="m-0 relative">
      <Link
        to={`/livre/${book.id}`}
        className="card card-interactive flex flex-col h-full overflow-hidden"
      >
        <Cover coverId={book.ol?.coverId ?? null} title={book.title} size="grid" />
        <span className="flex flex-col gap-0.5 p-2.5 flex-1 border-t border-ink-faint">
          <span className="font-serif italic leading-snug line-clamp-2">{book.title}</span>
          {book.author ? <span className="text-xs text-ink-soft truncate">{book.author}</span> : null}
          <span className="flex gap-1 flex-wrap mt-auto pt-1.5">
            <StatusChip status={book.status} />
            {book.verdict ? <VerdictChip verdict={book.verdict} /> : null}
          </span>
        </span>
      </Link>
      {onDelete ? (
        <button
          type="button"
          aria-label={`Supprimer « ${book.title} »`}
          title="Supprimer"
          className="absolute top-1.5 right-1.5 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-chip border border-ink-faint bg-paper-raised shadow-card text-ink-soft hover:text-madder hover:border-madder transition-colors duration-150"
          onClick={() => onDelete(book)}
        >
          <Trash2 size={17} aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}
