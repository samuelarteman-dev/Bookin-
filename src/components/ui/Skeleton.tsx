/**
 * Squelettes de chargement : la forme du contenu attendu, jamais un texte
 * « chargement en cours ». La pulsation se coupe avec prefers-reduced-motion.
 * Chaque squelette embarque un statut accessible pour les lecteurs d'écran.
 */

function Status({ label }: { label: string }) {
  return (
    <span role="status" className="sr-only">
      {label}
    </span>
  );
}

/** Ligne de texte factice. */
export function SkeletonLine({ className }: { className?: string }) {
  return <span aria-hidden="true" className={`skeleton h-3.5 ${className ?? ""}`} />;
}

/** Silhouette d'une carte de recommandation : vignette + lignes. */
export function RecoCardSkeleton() {
  return (
    <li aria-hidden="true" className="m-0 card p-3 flex gap-3">
      <span className="skeleton w-14 h-[84px] shrink-0" />
      <span className="flex flex-col gap-2 flex-1 pt-1">
        <SkeletonLine className="w-3/4" />
        <SkeletonLine className="w-1/2" />
        <SkeletonLine className="w-1/3 mt-auto" />
      </span>
    </li>
  );
}

/** Liste d'attente des recommandations. */
export function RecoListSkeleton({ count = 3, label }: { count?: number; label: string }) {
  return (
    <>
      <Status label={label} />
      <ul className="m-0 p-0 list-none flex flex-col gap-2">
        {Array.from({ length: count }, (_, i) => (
          <RecoCardSkeleton key={i} />
        ))}
      </ul>
    </>
  );
}

/** Silhouette d'un paragraphe de texte long. */
export function ParagraphSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <span aria-hidden="true" className="flex flex-col gap-2">
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonLine key={i} className={i === lines - 1 ? "w-2/3" : "w-full max-w-[60ch]"} />
      ))}
    </span>
  );
}

/** Attente d'une explication : trois lignes. */
export function ExplanationSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Status label={label} />
      <ParagraphSkeleton lines={3} />
    </div>
  );
}

/** Attente du portrait : deux paragraphes. */
export function PortraitSkeleton({ label }: { label: string }) {
  return (
    <div className="flex flex-col gap-4">
      <Status label={label} />
      <ParagraphSkeleton lines={4} />
      <ParagraphSkeleton lines={4} />
    </div>
  );
}
