import type { Audacity } from "../../lib/schema";
import { AUDACITY_LABELS } from "../../lib/labels";
import { useActions, useAppState } from "../../state/store";

/** Curseur d'audace : trois crans, appliqués à la prochaine génération (SPEC §8.2). */
export function AudacityDial() {
  const { prefs } = useAppState();
  const actions = useActions();
  const options: Audacity[] = ["safe", "balanced", "bold"];

  return (
    <section aria-label="Audace des recommandations" className="flex flex-col gap-2">
      <h2 className="font-serif text-xl m-0">Audace</h2>
      <div role="radiogroup" aria-label="Cran d'audace" className="flex flex-wrap gap-1.5">
        {options.map((a) => (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={prefs.audacity === a}
            onClick={() => actions.setAudacity(a)}
            className={`min-h-[44px] px-3 border text-sm font-semibold ${
              prefs.audacity === a
                ? "border-ink bg-ink text-paper"
                : "border-ink-faint text-ink-soft hover:bg-gold-pale"
            }`}
          >
            {AUDACITY_LABELS[a]}
          </button>
        ))}
      </div>
      <p className="m-0 text-sm text-ink-soft">
        Le changement marque ta liste « À rafraîchir » ; rien ne se régénère sans ton clic.
      </p>
    </section>
  );
}
