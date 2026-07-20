import { useId, useState } from "react";
import type { Recommendation } from "../../lib/schema";
import { failureDisplay } from "../../lib/labels";
import { useActions, useAppState, useNow, type FailureCode } from "../../state/store";
import { Cover } from "../ui/Cover";
import { ExplanationSkeleton } from "../ui/Skeleton";
import { ErrorNotice } from "../ui/ErrorNotice";
import { Badge } from "../library/BookCard";
import { ChatThread } from "./ChatThread";

interface RecoCardProps {
  kind: "main" | "contextual";
  reco: Recommendation;
}

type ExplanationState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; text: string }
  | { status: "error"; code: FailureCode };

/**
 * Carte de recommandation : le clic déplie la carte et déclenche (ou lit en
 * cache) l'explication. Actions « À lire » et « Pas pour moi » (SPEC §4.2).
 */
export function RecoCard({ kind, reco }: RecoCardProps) {
  const { online, aiBusy, rateLimitedUntil } = useAppState();
  const actions = useActions();
  const now = useNow();
  const frozen = rateLimitedUntil !== null && now < rateLimitedUntil;
  const contentId = useId();

  const [expanded, setExpanded] = useState(false);
  const [exp, setExp] = useState<ExplanationState>({ status: "idle" });
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const fetchExplanation = async () => {
    setExp({ status: "loading" });
    const res = await actions.explain({
      workKey: reco.ol.workKey,
      title: reco.title,
      author: reco.author,
    });
    if (res.ok) {
      setExp({ status: "done", text: res.text });
    } else if (res.code === "guard") {
      /* verrou single-flight, hors ligne ou gel : bouton manuel */
      setExp({ status: "idle" });
    } else {
      setExp({ status: "error", code: res.code });
    }
  };

  const toggle = () => {
    const next = !expanded;
    setExpanded(next);
    if (next && exp.status === "idle") void fetchExplanation();
  };

  const explainBlocked = !online || frozen || aiBusy.explain === true;

  return (
    <li className="m-0">
      <article className="card card-interactive overflow-hidden">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={contentId}
          onClick={toggle}
          className="w-full text-left flex gap-3 p-3 hover:bg-gold-pale cursor-pointer"
        >
          <Cover coverId={reco.ol.coverId} title={reco.title} size="M" />
          <span className="flex flex-col gap-1 min-w-0">
            <span className="font-serif italic text-lg leading-snug">{reco.title}</span>
            <span className="text-sm text-ink-soft">{reco.author}</span>
            <span className="mt-auto pt-1 flex gap-1.5 flex-wrap">
              {reco.status === "added" ? <Badge tone="gold">Dans ta bibliothèque</Badge> : null}
              <span className="text-xs text-ink-soft self-center">
                {expanded ? "Replier" : "Pourquoi ce livre ?"}
              </span>
            </span>
          </span>
        </button>

        {expanded ? (
          <div id={contentId} className="px-3 pb-3 flex flex-col gap-3 border-t border-ink-faint pt-3">
            {exp.status === "loading" ? (
              <ExplanationSkeleton label="L'IA écrit sa note de marge." />
            ) : null}

            {exp.status === "done" ? (
              <>
                <p className="m-0 prose-measure text-[0.95rem]">{exp.text}</p>
                <ChatThread workKey={reco.ol.workKey} title={reco.title} author={reco.author} />
              </>
            ) : null}

            {exp.status === "idle" ? (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  className="btn"
                  disabled={explainBlocked}
                  onClick={() => {
                    void fetchExplanation();
                  }}
                >
                  Obtenir l'explication
                </button>
                {!online ? <span className="text-sm text-ink-soft">hors ligne</span> : null}
                {aiBusy.explain ? (
                  <span className="text-sm text-ink-soft">Une explication se prépare déjà.</span>
                ) : null}
              </div>
            ) : null}

            {exp.status === "error" ? (
              (() => {
                const display = failureDisplay(exp.code);
                return display ? (
                  <ErrorNotice
                    message={display.message}
                    onRetry={
                      display.retryable
                        ? () => {
                            void fetchExplanation();
                          }
                        : undefined
                    }
                    retryDisabled={explainBlocked}
                  />
                ) : null;
              })()
            ) : null}

            {reco.status === "active" && !rejecting ? (
              <div className="flex gap-2 flex-wrap">
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => actions.addRecoToLibrary(kind, reco.id)}
                >
                  À lire
                </button>
                <button type="button" className="btn" onClick={() => setRejecting(true)}>
                  Pas pour moi
                </button>
              </div>
            ) : null}

            {reco.status === "active" && rejecting ? (
              <div className="flex flex-col gap-2 border border-ink-faint p-3">
                <label className="text-sm font-semibold flex flex-col gap-1">
                  Dis-lui pourquoi, elle apprendra.
                  <input
                    className="field"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="raison facultative"
                  />
                </label>
                <div className="flex gap-2 flex-wrap">
                  <button
                    type="button"
                    className="btn btn-danger"
                    onClick={() => actions.rejectReco(kind, reco.id, reason)}
                  >
                    Confirmer le rejet
                  </button>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      setRejecting(false);
                      setReason("");
                    }}
                  >
                    Annuler
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </article>
    </li>
  );
}
