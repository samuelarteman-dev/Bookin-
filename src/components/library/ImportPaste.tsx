import { useState } from "react";
import type { OpenLibraryRef } from "../../lib/schema";
import { resolveMany } from "../../lib/openLibrary";
import { failureDisplay } from "../../lib/labels";
import { useActions, useAppState, useNow, type FailureCode } from "../../state/store";
import { Ornament } from "../ui/Ornament";
import { Spinner } from "../ui/Spinner";
import { ErrorNotice } from "../ui/ErrorNotice";

export interface ImportedRow {
  id: string;
  title: string;
  author: string; // vide si inconnu
  ol: OpenLibraryRef | null;
}

interface ImportPasteProps {
  onReady: (rows: ImportedRow[]) => void;
  onCancel: () => void;
}

/** Pré-découpe grossière pour compter : sauts de ligne, points-virgules, virgules hors « Titre, Auteur ». */
export function roughSplit(raw: string): string[] {
  const lines = raw
    .split(/[\r\n;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const entries: string[] = [];
  for (const line of lines) {
    const parts = line
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length <= 2) {
      entries.push(line);
    } else {
      entries.push(...parts);
    }
  }
  return entries;
}

function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

type ParsedItem = { title: string; author: string | null };
type PacketState =
  | { state: "pending" }
  | { state: "ok"; items: ParsedItem[] }
  | { state: "failed"; code: FailureCode };

type Phase =
  | { name: "paste" }
  | { name: "parsing"; current: number; total: number }
  | { name: "packet_errors" }
  | { name: "enriching"; done: number; total: number };

/**
 * Import en vrac, phase 1 (SPEC §8.1) : collage, parsing par paquets
 * séquentiels d'environ 20 entrées, puis enrichissement Open Library.
 * Un paquet en échec se rejoue seul sans perdre les autres.
 */
export function ImportPaste({ onReady, onCancel }: ImportPasteProps) {
  const { online, rateLimitedUntil } = useAppState();
  const actions = useActions();
  const now = useNow();
  const frozen = rateLimitedUntil !== null && now < rateLimitedUntil;
  const frozenSeconds = frozen ? Math.ceil((rateLimitedUntil - now) / 1000) : 0;

  const [raw, setRaw] = useState("");
  const [phase, setPhase] = useState<Phase>({ name: "paste" });
  const [packets, setPackets] = useState<string[]>([]);
  const [packetStates, setPacketStates] = useState<PacketState[]>([]);
  const [retrying, setRetrying] = useState<number | null>(null);

  const entryCount = roughSplit(raw).length;

  const collectItems = (states: PacketState[]): ParsedItem[] =>
    states.flatMap((p) => (p.state === "ok" ? p.items : []));

  const enrich = async (items: ParsedItem[]) => {
    setPhase({ name: "enriching", done: 0, total: items.length });
    const outcomes = await resolveMany(
      items.map((it) => ({ title: it.title, author: it.author })),
      {
        lenient: true,
        onProgress: (done, total) => setPhase({ name: "enriching", done, total }),
      },
    );
    if (outcomes.some((o) => o.error?.kind === "network")) {
      actions.noteOnline(false);
    } else if (outcomes.length > 0) {
      actions.noteOnline(true);
    }
    onReady(
      items.map((it, i) => ({
        id: crypto.randomUUID(),
        title: it.title,
        author: it.author ?? "",
        ol: outcomes[i]?.ref ?? null,
      })),
    );
  };

  const runParse = async () => {
    const entries = roughSplit(raw);
    if (entries.length === 0) return;
    const packetTexts = chunk(entries, 20).map((c) => c.join("\n"));
    setPackets(packetTexts);
    const states: PacketState[] = packetTexts.map(() => ({ state: "pending" }));
    setPacketStates([...states]);
    for (let i = 0; i < packetTexts.length; i++) {
      setPhase({ name: "parsing", current: i + 1, total: packetTexts.length });
      const res = await actions.parseImportPacket(packetTexts[i]);
      states[i] = res.ok ? { state: "ok", items: res.items } : { state: "failed", code: res.code };
      setPacketStates([...states]);
    }
    if (states.some((s) => s.state === "failed")) {
      setPhase({ name: "packet_errors" });
    } else {
      await enrich(collectItems(states));
    }
  };

  const retryPacket = async (index: number) => {
    setRetrying(index);
    const res = await actions.parseImportPacket(packets[index]);
    setRetrying(null);
    setPacketStates((prev) => {
      const next = [...prev];
      next[index] = res.ok ? { state: "ok", items: res.items } : { state: "failed", code: res.code };
      if (next.every((s) => s.state === "ok")) {
        void enrich(collectItems(next));
      }
      return next;
    });
  };

  const continueWithoutFailed = async () => {
    const items = collectItems(packetStates);
    if (items.length > 0) await enrich(items);
  };

  return (
    <section aria-label="Import en vrac" className="flex flex-col gap-4">
      <header>
        <p className="overline m-0">Import en vrac</p>
        <h2 className="font-serif text-2xl m-0 mt-1">Colle ta liste</h2>
        <Ornament variant="rule" className="w-full h-2 text-ink-faint mt-2" />
      </header>

      {phase.name === "paste" ? (
        <>
          <p className="m-0 text-sm text-ink-soft max-w-prose">
            Lignes, virgules, tirets, numéros : colle ta liste telle quelle, l'IA fera le tri.
          </p>
          <textarea
            className="field min-h-[12rem] font-sans"
            value={raw}
            onChange={(e) => setRaw(e.target.value)}
            placeholder={"Germinal, Zola\nLa Horde du Contrevent\n1984 - George Orwell"}
            aria-label="Liste de livres à importer"
          />
          <p className="m-0 text-sm text-ink-soft" aria-live="polite">
            {entryCount === 0
              ? "Rien à analyser pour l'instant."
              : entryCount === 1
                ? "1 entrée présumée."
                : `${entryCount} entrées présumées.`}
          </p>
          <div className="flex flex-wrap gap-2 items-center">
            <button
              type="button"
              className="btn btn-primary"
              disabled={entryCount === 0 || !online || frozen}
              onClick={() => {
                void runParse();
              }}
            >
              Analyser la liste
            </button>
            <button type="button" className="btn" onClick={onCancel}>
              Retour
            </button>
            {!online ? <span className="text-sm text-ink-soft">hors ligne</span> : null}
            {frozen ? (
              <span className="text-sm text-ink-soft">
                L'IA sature. Souffle une minute, elle aussi. ({frozenSeconds} s)
              </span>
            ) : null}
          </div>
        </>
      ) : null}

      {phase.name === "parsing" ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <Spinner label={`Paquet ${phase.current} sur ${phase.total}`} />
          <p className="m-0 text-sm text-ink-soft">L'IA lit ta liste, paquet par paquet.</p>
        </div>
      ) : null}

      {phase.name === "packet_errors" ? (
        <div className="flex flex-col gap-3">
          <p className="m-0 text-sm">
            Certains paquets n'ont pas été lus. Rejoue-les un par un, ou continue sans eux.
          </p>
          <ul className="m-0 p-0 list-none flex flex-col gap-2">
            {packetStates.map((p, i) =>
              p.state === "failed" ? (
                <li key={i} className="flex flex-col gap-1">
                  <ErrorNotice
                    message={`Paquet ${i + 1} sur ${packetStates.length} : ${
                      failureDisplay(p.code)?.message ?? "échec de lecture."
                    }`}
                    onRetry={() => {
                      void retryPacket(i);
                    }}
                    retryDisabled={retrying !== null || !online || frozen}
                  />
                </li>
              ) : null,
            )}
          </ul>
          {retrying !== null ? <Spinner label="Nouvelle tentative." /> : null}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn"
              disabled={collectItems(packetStates).length === 0 || retrying !== null}
              onClick={() => {
                void continueWithoutFailed();
              }}
            >
              Continuer sans les paquets en échec
            </button>
            <button type="button" className="btn" onClick={onCancel}>
              Abandonner l'import
            </button>
          </div>
        </div>
      ) : null}

      {phase.name === "enriching" ? (
        <div className="flex flex-col gap-2" aria-live="polite">
          <Spinner label={`Vérification Open Library : ${phase.done} sur ${phase.total}`} />
          <p className="m-0 text-sm text-ink-soft">
            Chaque livre passe au contrôle d'identité, trois par trois.
          </p>
        </div>
      ) : null}
    </section>
  );
}
