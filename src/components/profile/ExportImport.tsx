import { useRef, useState } from "react";
import { useActions, type ImportSummary } from "../../state/store";
import { formatDay } from "../../lib/labels";
import { downloadJson, exportFileName } from "../ui/ErrorBoundary";
import { ConfirmDialog } from "../ui/ConfirmDialog";
import { ErrorNotice } from "../ui/ErrorNotice";

/** Export JSON complet et import par remplacement intégral après confirmation (SPEC §3.4). */
export function ExportImport() {
  const actions = useActions();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<ImportSummary | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [doneNote, setDoneNote] = useState<string | null>(null);

  const onExport = () => {
    downloadJson(exportFileName(), actions.buildExport());
  };

  const onPickFile = async (file: File | null) => {
    setImportError(null);
    setDoneNote(null);
    if (!file) return;
    const text = await file.text();
    const outcome = actions.readImportFile(text);
    if (!outcome.ok) {
      setImportError(outcome.message);
    } else {
      setPending(outcome.summary);
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const summaryLine = (s: ImportSummary): string => {
    const books = s.books <= 1 ? `${s.books} livre` : `${s.books} livres`;
    const rejects = s.rejects <= 1 ? `${s.rejects} rejet` : `${s.rejects} rejets`;
    const portrait = s.profileDate ? `portrait du ${formatDay(s.profileDate)}` : "sans portrait";
    return `${books}, ${rejects}, ${portrait}.`;
  };

  return (
    <section aria-label="Export et import" className="flex flex-col gap-3">
      <h2 className="font-serif text-xl m-0">Tes données</h2>
      <p className="m-0 text-sm text-ink-soft max-w-prose">
        Tout vit dans ce navigateur. Exporte régulièrement ; l'import remplace tout, sans fusion.
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn" onClick={onExport}>
          Exporter (JSON)
        </button>
        <button type="button" className="btn" onClick={() => fileRef.current?.click()}>
          Importer un export
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
          onChange={(e) => {
            void onPickFile(e.target.files?.[0] ?? null);
          }}
        />
      </div>

      {importError ? <ErrorNotice message={importError} /> : null}
      {doneNote ? (
        <p role="status" className="m-0 text-sm border border-gold bg-gold-pale px-3 py-2">
          {doneNote}
        </p>
      ) : null}

      <ConfirmDialog
        open={pending !== null}
        title="Remplacer tes données ?"
        confirmLabel="Remplacer tout"
        danger
        onConfirm={() => {
          if (pending) {
            actions.applyImport(pending.data);
            setDoneNote("Données remplacées. Bienvenue chez toi.");
          }
          setPending(null);
        }}
        onCancel={() => setPending(null)}
      >
        {pending ? (
          <p className="m-0">
            {summaryLine(pending)} Remplacer tes données actuelles ? Rien ne sera fusionné.
          </p>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
