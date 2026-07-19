import { useEffect, useRef, type ReactNode } from "react";
import { Ornament } from "./Ornament";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Dialogue de confirmation fileté, navigable au clavier, Échap pour annuler. */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="confirm-dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
    >
      <div className="p-5 flex flex-col gap-4">
        <header>
          <h2 id="confirm-dialog-title" className="font-serif text-xl m-0">
            {title}
          </h2>
          <Ornament variant="rule" className="w-full h-2 text-ink-faint mt-2" />
        </header>
        <div className="text-sm leading-relaxed">{children}</div>
        <footer className="flex flex-wrap gap-2 justify-end">
          <button type="button" className="btn" onClick={onCancel}>
            {cancelLabel ?? "Annuler"}
          </button>
          <button
            type="button"
            className={danger ? "btn btn-danger" : "btn btn-primary"}
            onClick={onConfirm}
          >
            {confirmLabel}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
