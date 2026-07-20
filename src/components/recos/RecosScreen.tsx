import { useState } from "react";
import { useActions, useAppState, useNow, type FailureCode } from "../../state/store";
import { isMainStale, mainCooldownRemaining } from "../../lib/selectors";
import { usePageTitle } from "../../lib/usePageTitle";
import { failureDisplay, formatDate, AUDACITY_LABELS } from "../../lib/labels";
import { Ornament } from "../ui/Ornament";
import { RecoListSkeleton } from "../ui/Skeleton";
import { ErrorNotice } from "../ui/ErrorNotice";
import { RecoCard } from "./RecoCard";
import { ContextualForm } from "./ContextualForm";
import { ContextualBlock } from "./ContextualBlock";
import { FeedView } from "./FeedView";

type Tab = "today" | "feed";

/** Recommandations : segment « Aujourd'hui / Fil » (SPEC §4 et §8.2). */
export function RecosScreen() {
  usePageTitle("Recommandations");
  const state = useAppState();
  const actions = useActions();
  const now = useNow();
  const [tab, setTab] = useState<Tab>("today");
  const [mainError, setMainError] = useState<FailureCode | null>(null);
  const [ctxError, setCtxError] = useState<FailureCode | null>(null);

  const { recs, meta, prefs, profile, aiBusy, online, rateLimitedUntil } = state;
  const busy = aiBusy.recommend === true;
  const frozen = rateLimitedUntil !== null && now < rateLimitedUntil;
  const frozenSeconds = frozen ? Math.ceil((rateLimitedUntil - now) / 1000) : 0;
  const cooldown = mainCooldownRemaining(meta, now);
  const stale = isMainStale(meta, prefs, profile, recs.main);

  const generateDisabled = busy || !online || frozen || cooldown > 0;
  const contextualDisabled = busy || !online || frozen;

  const generate = async () => {
    setMainError(null);
    const res = await actions.generateMain();
    if (!res.ok && res.code !== "guard") setMainError(res.code);
  };

  const generateContextual = async (context: string): Promise<boolean> => {
    setCtxError(null);
    const res = await actions.generateContextual(context);
    if (!res.ok && res.code !== "guard") setCtxError(res.code);
    return res.ok;
  };

  const mainItems = recs.main
    ? recs.main.items.filter((r) => r.status === "active" || r.status === "added")
    : [];

  const guardCaption = !online
    ? "hors ligne"
    : frozen
      ? `L'IA sature. Souffle une minute, elle aussi. (${frozenSeconds} s)`
      : cooldown > 0
        ? `Prochaine génération possible dans ${cooldown} s.`
        : null;

  return (
    <div className="flex flex-col gap-4">
      <header className="pt-4 text-center flex flex-col items-center gap-1">
        <p className="overline m-0">Bookiné</p>
        <h1 className="font-serif text-3xl m-0">Recommandations</h1>
        <Ornament variant="arc" className="w-60 h-7 text-ink" />
      </header>

      <div role="group" aria-label="Aujourd'hui ou fil" className="flex justify-center gap-1.5">
        {(
          [
            ["today", "Aujourd'hui"],
            ["feed", "Fil"],
          ] as [Tab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
            className={`min-h-[44px] px-4 border rounded-full text-sm font-semibold transition-colors duration-150 ${
              tab === key
                ? "border-ink bg-ink text-paper"
                : "border-ink-faint text-ink-soft hover:bg-gold-pale"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "feed" ? (
        <FeedView onGoToday={() => setTab("today")} />
      ) : (
        <div className="flex flex-col gap-4">
          <section aria-label="Liste principale" className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-serif text-xl m-0">Liste vivante</h2>
                {stale ? (
                  <span className="inline-block border border-gold bg-gold-pale px-2 py-0.5 text-xs font-semibold">
                    À rafraîchir
                  </span>
                ) : null}
              </div>
              {recs.main ? (
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={generateDisabled}
                  onClick={() => {
                    void generate();
                  }}
                >
                  Régénérer
                </button>
              ) : null}
            </div>

            {recs.main ? (
              <p className="m-0 text-sm text-ink-soft">
                Liste du {formatDate(recs.main.generatedAt)} · {AUDACITY_LABELS[recs.main.audacity]}
              </p>
            ) : null}

            {guardCaption ? (
              <p className="m-0 text-sm text-ink-soft" aria-live="polite">
                {guardCaption}
              </p>
            ) : null}

            {busy ? (
              <RecoListSkeleton count={3} label="Génération et vérification Open Library." />
            ) : null}

            {mainError
              ? (() => {
                  const display = failureDisplay(mainError);
                  return display ? (
                    <ErrorNotice
                      message={display.message}
                      onRetry={
                        display.retryable
                          ? () => {
                              void generate();
                            }
                          : undefined
                      }
                      retryDisabled={generateDisabled}
                    />
                  ) : null;
                })()
              : null}

            {!recs.main && !busy ? (
              <div className="text-center flex flex-col items-center gap-3 py-6">
                <Ornament variant="fleuron" className="w-24 h-4 text-ink-faint" />
                <p className="m-0 prose-measure text-[0.95rem]">
                  Aucune liste pour l'instant. Note quelques livres, puis lance la première
                  génération : l'IA propose, Open Library vérifie.
                </p>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={generateDisabled}
                  onClick={() => {
                    void generate();
                  }}
                >
                  Générer ma première liste
                </button>
              </div>
            ) : null}

            {recs.main && mainItems.length === 0 && !busy ? (
              <p className="m-0 text-sm text-ink-soft">
                Tout est traité. Régénère quand l'envie te prend.
              </p>
            ) : null}

            {mainItems.length > 0 ? (
              <ul className="m-0 p-0 list-none flex flex-col gap-2">
                {mainItems.map((r) => (
                  <RecoCard key={r.id} kind="main" reco={r} />
                ))}
              </ul>
            ) : null}
          </section>

          <ContextualForm
            disabled={contextualDisabled}
            busy={busy}
            onSubmit={generateContextual}
          />

          {ctxError
            ? (() => {
                const display = failureDisplay(ctxError);
                return display ? (
                  <ErrorNotice message={display.message} />
                ) : null;
              })()
            : null}

          {recs.contextual ? <ContextualBlock batch={recs.contextual} /> : null}
        </div>
      )}
    </div>
  );
}
