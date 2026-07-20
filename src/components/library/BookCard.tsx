import { Link } from "react-router-dom";
import { Trash2 } from "lucide-react";
import type { Book } from "../../lib/schema";
import { STATUS_LABELS, VERDICT_LABELS } from "../../lib/labels";
import { Cover } from "../ui/Cover";

/** Pastille d'état rectangulaire, filet fin. */
export function Badge({ children, tone }: { children: string; tone?: "madder" | "gold" }) {
  const toneClass =
    tone === "madder"
      ? "border-madder text-madder"
      : tone === "gold"
        ? "border-gold bg-gold-pale text-ink"
        : "border-ink-faint text-ink-soft";
  return (
    <span className={`inline-block border px-1.5 py-0.5 text-xs font-semibold ${toneClass}`}>
      {children}
    </span>
  );
}

interface BookCardProps {
  book: Book;
  onDelete?: (book: Book) => void;
}

export function BookCard({ book, onDelete }: BookCardProps) {
  return (
    <li className="m-0 flex items-stretch border border-ink-faint bg-paper">
      <Link
        to={`/livre/${book.id}`}
        className="flex flex-1 min-w-0 gap-3 p-3 hover:bg-gold-pale"
      >
        <Cover coverId={book.ol?.coverId ?? null} title={book.title} size="M" />
        <span className="flex flex-col gap-1 min-w-0">
          <span className="font-serif italic text-lg leading-snug">{book.title}</span>
          {book.author ? <span className="text-sm text-ink-soft">{book.author}</span> : null}
          <span className="flex gap-1.5 flex-wrap mt-auto pt-1">
            <Badge>{STATUS_LABELS[book.status]}</Badge>
            {book.verdict ? (
              <Badge tone={book.verdict === "abandoned" ? "madder" : undefined}>
                {VERDICT_LABELS[book.verdict]}
              </Badge>
            ) : null}
          </span>
        </span>
      </Link>
      {onDelete ? (
        <button
          type="button"
          aria-label={`Supprimer « ${book.title} »`}
          title="Supprimer"
          className="min-w-[44px] min-h-[44px] flex items-center justify-center self-stretch border-l border-ink-faint text-ink-soft hover:text-madder hover:bg-gold-pale"
          onClick={() => onDelete(book)}
        >
          <Trash2 size={18} aria-hidden="true" />
        </button>
      ) : null}
    </li>
  );
}
