import { useAppState } from "../../state/store";
import { libraryStats } from "../../lib/selectors";

/** Compteurs composés typographiquement : grands chiffres Caslon, filets fins, zéro graphique (SPEC §12). */
export function StatsBlock() {
  const { library } = useAppState();
  const stats = libraryStats(library, new Date());

  const cells: { value: string; label: string }[] = [
    { value: String(stats.finished), label: "lus" },
    { value: String(stats.reading), label: "en cours" },
    { value: String(stats.toRead), label: "à lire" },
    { value: String(stats.loved), label: "aimés" },
    { value: String(stats.disliked), label: "pas aimés" },
    { value: String(stats.abandoned), label: "abandonnés" },
    { value: `${stats.abandonRate} %`, label: "taux d'abandon" },
    { value: String(stats.ratedThisYear), label: "notés cette année" },
  ];

  return (
    <section aria-label="Statistiques" className="flex flex-col gap-3">
      <h2 className="font-serif text-xl m-0">Tes chiffres</h2>
      <dl className="m-0 grid grid-cols-2 sm:grid-cols-4 gap-x-4 gap-y-5">
        {cells.map((cell) => (
          <div key={cell.label} className="border-t border-ink-faint pt-2 flex flex-col gap-0.5">
            <dd className="m-0 font-serif text-3xl leading-none">{cell.value}</dd>
            <dt className="overline">{cell.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
