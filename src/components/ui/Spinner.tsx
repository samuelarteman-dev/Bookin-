/** Témoin d'attente typographique : trois carrés qui respirent, zéro rond. */

interface SpinnerProps {
  label?: string;
}

export function Spinner({ label }: SpinnerProps) {
  return (
    <span role="status" className="inline-flex items-center gap-2 text-ink-soft">
      <span className="inline-flex items-center gap-1" aria-hidden="true">
        <span className="spinner-dot" />
        <span className="spinner-dot" />
        <span className="spinner-dot" />
      </span>
      <span className="text-sm">{label ?? "Ça travaille."}</span>
    </span>
  );
}
