import { useAppState, useNow, type FailureCode } from "../../state/store";
import { canGenerateProfile, ratedCount } from "../../lib/selectors";
import { failureDisplay, formatDate } from "../../lib/labels";
import { Ornament } from "../ui/Ornament";
import { PortraitSkeleton } from "../ui/Skeleton";
import { ErrorNotice } from "../ui/ErrorNotice";

interface PortraitBlockProps {
  loading: boolean;
  error: FailureCode | null;
  onGenerate: () => void;
}

/** Portrait de lecteur : deux paragraphes en Caslon, bouton actif dès 6 livres notés (SPEC §8.5). */
export function PortraitBlock({ loading, error, onGenerate }: PortraitBlockProps) {
  const { profile, library, online, aiBusy, rateLimitedUntil } = useAppState();
  const now = useNow();
  const frozen = rateLimitedUntil !== null && now < rateLimitedUntil;
  const frozenSeconds = frozen ? Math.ceil((rateLimitedUntil - now) / 1000) : 0;
  const rated = ratedCount(library);
  const unlocked = canGenerateProfile(rated);
  const disabled = !unlocked || loading || !online || frozen || aiBusy.profile === true;

  return (
    <section aria-label="Portrait de lecteur" className="flex flex-col gap-3">
      <h2 className="font-serif text-xl m-0">Ton portrait</h2>

      {profile ? (
        <div className="flex flex-col gap-3">
          {profile.text.split(/\n\s*\n/).map((paragraph, i) => (
            <p key={i} className="m-0 prose-measure">
              {paragraph}
            </p>
          ))}
          <p className="m-0 text-sm text-ink-soft">
            Portrait du {formatDate(profile.generatedAt)}, fondé sur {profile.ratedCount} livres
            notés.
          </p>
        </div>
      ) : (
        <p className="m-0 prose-measure text-[0.95rem]">
          Pas encore de portrait. Note des livres, dis pourquoi, et l'IA écrira qui tu es en
          lecture. Sans complaisance.
        </p>
      )}

      {loading ? <PortraitSkeleton label="L'IA écrit ton portrait." /> : null}

      {error
        ? (() => {
            const display = failureDisplay(error);
            return display ? (
              <ErrorNotice
                message={display.message}
                onRetry={display.retryable ? onGenerate : undefined}
                retryDisabled={disabled}
              />
            ) : null;
          })()
        : null}

      <div className="flex items-center gap-3 flex-wrap">
        <button type="button" className="btn btn-primary" disabled={disabled} onClick={onGenerate}>
          {profile ? "Régénérer mon portrait" : "Générer mon portrait"}
        </button>
        {!unlocked ? (
          <span className="text-sm text-ink-soft">
            Note au moins 6 livres pour débloquer ton portrait. Tu en es à {rated}.
          </span>
        ) : null}
        {!online ? <span className="text-sm text-ink-soft">hors ligne</span> : null}
        {frozen ? (
          <span className="text-sm text-ink-soft">
            L'IA sature. Souffle une minute, elle aussi. ({frozenSeconds} s)
          </span>
        ) : null}
      </div>
      <Ornament variant="fleuron" className="w-32 h-4 text-ink-faint" />
    </section>
  );
}
