import type { Audacity, Density, Length, Pace, Prefs } from "../../lib/schema";
import {
  AUDACITY_LABELS,
  DENSITY_LABELS,
  LENGTH_LABELS,
  PACE_LABELS,
} from "../../lib/labels";
import { useActions, useAppState } from "../../state/store";

/** Résumé lisible d'un coup d'œil : « Tu cherches du court, exigeant… ». */
function summary(prefs: Prefs): string {
  const parts: string[] = [];
  if (prefs.length === "short") parts.push("du court");
  if (prefs.length === "long") parts.push("du long");
  if (prefs.density === "easy") parts.push("facile à lire");
  if (prefs.density === "demanding") parts.push("exigeant");
  if (prefs.pace === "fast") parts.push("qui avance vite");
  if (prefs.pace === "slow") parts.push("lent et contemplatif");
  if (prefs.audacity === "safe") parts.push("en valeur sûre");
  if (prefs.audacity === "bold") parts.push("qui te sort de ta zone");
  if (parts.length === 0) {
    return "Réglage neutre : l'IA navigue sur tes goûts seuls.";
  }
  const joined =
    parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")}, et ${parts[parts.length - 1]}`;
  return `Tu cherches ${joined}.`;
}

interface AxisProps<T extends string> {
  label: string;
  options: T[];
  labels: Record<T, string>;
  value: T;
  onChange: (v: T) => void;
}

function Axis<T extends string>({ label, options, labels, value, onChange }: AxisProps<T>) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-sm font-semibold">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={value === option}
            onClick={() => onChange(option)}
            className={`min-h-[44px] px-3 border rounded-chip text-sm font-semibold transition-colors duration-150 ${
              value === option
                ? "border-ink bg-ink text-paper"
                : "border-ink-faint text-ink-soft hover:bg-gold-pale"
            }`}
          >
            {labels[option]}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Personnalisation à quatre axes : audace, densité, rythme, format (SPEC §8.2).
 * Tout changement marque la liste « À rafraîchir », rien ne se régénère seul.
 */
export function PersonalizationPanel() {
  const { prefs } = useAppState();
  const actions = useActions();
  const neutral =
    prefs.audacity === "balanced" &&
    prefs.density === "any" &&
    prefs.pace === "any" &&
    prefs.length === "any";

  return (
    <section aria-label="Personnalisation des recommandations" className="flex flex-col gap-3">
      <h2 className="font-serif text-xl m-0">Personnalisation</h2>
      <p className="m-0 text-sm border-l-2 border-gold pl-2.5">{summary(prefs)}</p>

      <Axis<Audacity>
        label="Audace"
        options={["safe", "balanced", "bold"]}
        labels={AUDACITY_LABELS}
        value={prefs.audacity}
        onChange={(audacity) => actions.setPrefs({ audacity })}
      />
      <Axis<Density>
        label="Densité"
        options={["easy", "any", "demanding"]}
        labels={DENSITY_LABELS}
        value={prefs.density}
        onChange={(density) => actions.setPrefs({ density })}
      />
      <Axis<Pace>
        label="Rythme"
        options={["fast", "any", "slow"]}
        labels={PACE_LABELS}
        value={prefs.pace}
        onChange={(pace) => actions.setPrefs({ pace })}
      />
      <Axis<Length>
        label="Format"
        options={["short", "any", "long"]}
        labels={LENGTH_LABELS}
        value={prefs.length}
        onChange={(length) => actions.setPrefs({ length })}
      />

      <div className="flex items-center gap-3 flex-wrap">
        <button
          type="button"
          className="btn"
          disabled={neutral}
          onClick={() => actions.resetPrefs()}
        >
          Tout remettre au neutre
        </button>
        <p className="m-0 text-sm text-ink-soft">
          Le changement marque ta liste « À rafraîchir » ; rien ne se régénère sans ton clic.
        </p>
      </div>
    </section>
  );
}
