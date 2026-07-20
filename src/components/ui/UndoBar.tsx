interface UndoBarProps {
  message: string;
  actionLabel: string;
  onAction: () => void;
}

/**
 * Bande discrète en bas d'écran, au-dessus de la barre d'onglets : le filet
 * qui évite le drame après une suppression. Volatile, jamais persistée.
 */
export function UndoBar({ message, actionLabel, onAction }: UndoBarProps) {
  return (
    <div
      role="status"
      className="fixed bottom-[68px] left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-ink text-paper rounded-card shadow-card-hover pl-4 pr-1 py-1 max-w-[calc(100vw-1.5rem)]"
    >
      <span className="text-sm truncate">{message}</span>
      <button
        type="button"
        className="min-h-[44px] px-3 font-semibold text-gold-pale hover:text-paper underline underline-offset-4 shrink-0"
        onClick={onAction}
      >
        {actionLabel}
      </button>
    </div>
  );
}
