import { useEffect, useState } from "react";
import { coverUrl } from "../../lib/openLibrary";

interface CoverProps {
  coverId: number | null;
  title: string;
  size: "M" | "L";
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

  const dims = size === "L" ? "w-40 h-60" : "w-14 h-[84px]";
  const boxClass = `${dims} shrink-0 ${className ?? ""}`;

  if (coverId !== null && !failed) {
    return (
      <img
        src={coverUrl(coverId, size)}
        alt=""
        loading="lazy"
        draggable={false}
        onError={() => setFailed(true)}
        className={`${boxClass} object-cover border border-ink-faint bg-paper-deep`}
      />
    );
  }

  return (
    <div
      aria-hidden="true"
      className={`${boxClass} border border-ink-faint bg-paper-deep flex flex-col items-center justify-center gap-1 text-ink-soft`}
    >
      <span className={`font-serif ${size === "L" ? "text-4xl" : "text-lg"}`}>{initials(title)}</span>
      <svg
        viewBox="0 0 24 8"
        className={size === "L" ? "w-10" : "w-6"}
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
