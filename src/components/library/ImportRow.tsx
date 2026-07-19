import type { Verdict } from "../../lib/schema";
import { VERDICT_LABELS } from "../../lib/labels";
import { Cover } from "../ui/Cover";
import { Badge } from "./BookCard";
import { Spinner } from "../ui/Spinner";

export interface ImportRowFlags {
  dupLibrary: boolean;
  dupInternal: boolean;
}

interface ImportRowProps {
  title: string;
  author: string;
  identified: boolean;
  coverId: number | null;
  checked: boolean;
  verdict: Verdict;
  showVerdict: boolean;
  searching: boolean;
  flags: ImportRowFlags;
  online: boolean;
  onToggle: (checked: boolean) => void;
  onTitle: (v: string) => void;
  onAuthor: (v: string) => void;
  onVerdict: (v: Verdict) => void;
  onResearch: () => void;
}

/** Une ligne d'import : identifiée, doublon ou non identifiée (SPEC §8.1). */
export function ImportRow({
  title,
  author,
  identified,
  coverId,
  checked,
  verdict,
  showVerdict,
  searching,
  flags,
  online,
  onToggle,
  onTitle,
  onAuthor,
  onVerdict,
  onResearch,
}: ImportRowProps) {
  const dup = flags.dupLibrary || flags.dupInternal;
  return (
    <li
      className={`border p-3 flex gap-3 items-start ${
        dup ? "border-ink-faint opacity-60" : "border-ink-faint"
      }`}
    >
      <input
        type="checkbox"
        className="w-5 h-5 accent-ink shrink-0 mt-1"
        checked={checked && !dup}
        disabled={dup}
        onChange={(e) => onToggle(e.target.checked)}
        aria-label={`Importer « ${title} »`}
      />
      <Cover coverId={coverId} title={title} size="M" />
      <div className="flex flex-col gap-1.5 min-w-0 grow">
        {identified ? (
          <>
            <span className="font-serif italic leading-snug">{title}</span>
            {author ? <span className="text-sm text-ink-soft">{author}</span> : null}
          </>
        ) : (
          <div className="flex flex-col gap-1.5">
            <input
              className="field"
              value={title}
              onChange={(e) => onTitle(e.target.value)}
              aria-label="Titre à corriger"
            />
            <input
              className="field"
              value={author}
              onChange={(e) => onAuthor(e.target.value)}
              placeholder="Auteur ou autrice"
              aria-label="Auteur à corriger"
            />
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                className="btn"
                onClick={onResearch}
                disabled={searching || !online || title.trim().length === 0}
              >
                Rechercher à nouveau
              </button>
              {searching ? <Spinner label="Recherche." /> : null}
            </div>
          </div>
        )}
        <div className="flex gap-1.5 flex-wrap items-center">
          {flags.dupLibrary ? <Badge>déjà dans ta bibliothèque</Badge> : null}
          {!flags.dupLibrary && flags.dupInternal ? <Badge>en double dans ta liste</Badge> : null}
          {!identified && !dup ? <Badge tone="gold">sans correspondance</Badge> : null}
        </div>
        {showVerdict && checked && !dup ? (
          <label className="flex items-center gap-2 text-sm font-semibold">
            Verdict
            <select
              className="field max-w-40"
              value={verdict}
              onChange={(e) => onVerdict(e.target.value as Verdict)}
            >
              {(Object.keys(VERDICT_LABELS) as Verdict[]).map((v) => (
                <option key={v} value={v}>
                  {VERDICT_LABELS[v]}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
    </li>
  );
}
