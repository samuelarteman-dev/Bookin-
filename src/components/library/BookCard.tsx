import { Link } from "react-router-dom";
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

export function BookCard({ book }: { book: Book }) {
  return (
    <li className="m-0">
      <Link
        to={`/livre/${book.id}`}
        className="flex gap-3 p-3 border border-ink-faint bg-paper hover:bg-gold-pale"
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
    </li>
  );
}
