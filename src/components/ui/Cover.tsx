import { useEffect, useState } from "react";
import { coverUrl } from "../../lib/openLibrary";

interface CoverProps {
  coverId: number | null;
  title: string;
  /** M : vignette de liste ; L : fiche ; grid : pleine largeur de carte, ratio 2/3 réservé. */
  size: "M" | "L" | "grid";
  className?: string;
}

/** Initiales du titre pour l'espace réservé : deux lettres au plus. */
function initials(title: string): string {
  const words = title
    .split(/\s+/)
    .map((w) => w.replace(/[^\p{L}\p{N}]/gu, ""))
    .filter((w) => w.length > 0);
  const significant = words.filter((w) => w.length > 2);
  const pool = significant.length > 0 ? significant : words;
  return pool
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
}

/**
 * Couverture Open Library, ou espace réservé typographique : bloc crème
 * foncé, filet, initiales en Caslon, petit fleuron (SPEC §7.1 et §13.3).
 */
export function Cover({ coverId, title, size, className }: CoverProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [coverId]);

  const dims =
    size === "L" ? "w-40 h-60" : size === "grid" ? "w-full aspect-[2/3] h-auto" : "w-14 h-[84px]";
  const boxClass = `${dims} shrink-0 ${className ?? ""}`;
  const imgSize = size === "grid" ? "L" : size;

  if (coverId !== null && !failed) {
    return (
      <img
        src={coverUrl(coverId, imgSize)}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
        className={`${boxClass} object-cover ${size === "grid" ? "" : "border border-ink-faint"} bg-paper-deep`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${boxClass} ${size === "grid" ? "" : "border border-ink-faint"} bg-paper-deep flex flex-col items-center justify-center gap-1 text-ink-soft`}
    >
      <span className={`font-serif ${size === "M" ? "text-lg" : "text-4xl"}`}>{initials(title)}</span>
      <svg
        viewBox="0 0 24 8"
        className={size === "M" ? "w-6" : "w-10"}
        fill="none"
        stroke="currentColor"
        aria-hidden="true"
      >
        <line x1="0" y1="4" x2="8" y2="4" strokeWidth="1" />
        <path d="M12 1 l3 3 -3 3 -3 -3 z" strokeWidth="1" />
        <line x1="16" y1="4" x2="24" y2="4" strokeWidth="1" />
      </svg>
    </div>
  );
}
