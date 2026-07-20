import { useState } from "react";
import { useActions, useAppState, useNow, type FailureCode } from "../../state/store";
import { THREAD_MAX_MESSAGES, type Book } from "../../lib/schema";
import { norm } from "../../lib/normalize";
import { failureDisplay } from "../../lib/labels";
import { ErrorNotice } from "../ui/ErrorNotice";
import { SkeletonLine } from "../ui/Skeleton";

interface ChatThreadProps {
  workKey: string;
  title: string;
  author: string;
}

/** Questions suggérées, générées localement selon le livre et la bibliothèque. */
function suggestedQuestions(author: string, library: Book[]): string[] {
  const out: string[] = ["C'est long ?"];
  const sameAuthor = library.filter((b) => b.author && norm(b.author) === norm(author));
  const dropped = sameAuthor.find((b) => b.verdict === "abandoned");
  if (dropped) {
    out.push(`Pourquoi tu me proposes ça alors que j'ai lâché « ${dropped.title} » ?`);
  } else if (sameAuthor.length === 0) {
    out.push(`Par où commencer chez ${author} ?`);
  } else {
    out.push(`Meilleur que « ${sameAuthor[0].title} » ?`);
  }
  out.push("Qu'est-ce qui va m'agacer dedans ?");
  return out;
}

/**
 * Fil de discussion sur un livre précis, sous l'explication (SPEC §5.5 et §8.7).
 * Persisté avec la recommandation, plafonné à dix messages, réponses en cache.
 */
export function ChatThread({ workKey, title, author }: ChatThreadProps) {
  const { threads, library, online, aiBusy, rateLimitedUntil } = useAppState();
  const actions = useActions();
  const now = useNow();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<{ code: FailureCode; question: string } | null>(null);

  const messages = threads[workKey]?.messages ?? [];
  const full = messages.length > THREAD_MAX_MESSAGES - 2;
  const frozen = rateLimitedUntil !== null && now < rateLimitedUntil;
  const blocked = !online || frozen || aiBusy.chat === true || pending !== null;

  const asked = new Set(messages.filter((m) => m.role === "user").map((m) => norm(m.text)));
  const pills = suggestedQuestions(author, library).filter((q) => !asked.has(norm(q)));

  const ask = async (question: string) => {
    const q = question.trim();
    if (!q || full) return;
    setError(null);
    setPending(q);
    setDraft("");
    const res = await actions.askBook({ workKey, title, author, question: q });
    setPending(null);
    if (!res.ok && res.code !== "guard") setError({ code: res.code, question: q });
  };

  if (!open) {
    return (
      <div>
        <button type="button" className="btn" onClick={() => setOpen(true)}>
          {messages.length > 0 ? "Reprendre le fil" : "Lui demander"}
        </button>
      </div>
    );
  }

  return (
    <section aria-label={`Discussion sur ${title}`} className="flex flex-col gap-3 border-t border-ink-faint pt-3">
      {messages.length > 0 ? (
        <ul className="m-0 p-0 list-none flex flex-col gap-2.5">
          {messages.map((m, i) => (
            <li key={i} className="m-0">
              {m.role === "user" ? (
                <p className="m-0 text-sm font-semibold border-l-2 border-gold pl-2.5">{m.text}</p>
              ) : (
                <p className="m-0 prose-measure text-[0.95rem]">{m.text}</p>
              )}
            </li>
          ))}
        </ul>
      ) : null}

      {pending ? (
        <div className="flex flex-col gap-2">
          <p className="m-0 text-sm font-semibold border-l-2 border-gold pl-2.5">{pending}</p>
          <span role="status" className="sr-only">
            L'IA prépare sa réponse.
          </span>
          <SkeletonLine className="w-full max-w-[52ch]" />
          <SkeletonLine className="w-2/3" />
        </div>
      ) : null}

      {error
        ? (() => {
            const display = failureDisplay(error.code);
            return display ? (
              <ErrorNotice
                message={display.message}
                onRetry={
                  display.retryable
                    ? () => {
                        void ask(error.question);
                      }
                    : undefined
                }
                retryDisabled={blocked}
              />
            ) : null;
          })()
        : null}

      {full ? (
        <p className="m-0 text-sm text-ink-soft">
          Ce fil est plein : dix messages, l'essentiel est dit. Le reste se joue entre le livre
          et toi.
        </p>
      ) : (
        <>
          {pills.length > 0 ? (
            <div className="flex gap-1.5 flex-wrap">
              {pills.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={blocked}
                  className="min-h-[44px] px-3 border border-ink-faint rounded-full text-sm text-ink-soft hover:bg-gold-pale transition-colors duration-150 disabled:opacity-50"
                  onClick={() => {
                    void ask(q);
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
          ) : null}
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void ask(draft);
            }}
          >
            <input
              className="field flex-1"
              value={draft}
              maxLength={500}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ta question sur ce livre…"
              aria-label={`Ta question sur ${title}`}
            />
            <button type="submit" className="btn" disabled={blocked || !draft.trim()}>
              Envoyer
            </button>
          </form>
          {!online ? <span className="text-sm text-ink-soft">hors ligne</span> : null}
        </>
      )}
    </section>
  );
}
