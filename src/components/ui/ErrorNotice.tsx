/** Encart d'erreur inline : filet garance, fond crème, jamais de toast (SPEC §9.2). */

interface ErrorNoticeProps {
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
  retryDisabled?: boolean;
}

export function ErrorNotice({ message, onRetry, retryLabel, retryDisabled }: ErrorNoticeProps) {
  return (
    <div role="alert" className="border border-madder bg-paper rounded-card p-3 flex flex-col gap-2">
      <p className="text-madder text-sm font-semibold m-0">{message}</p>
      {onRetry ? (
        <div>
          <button type="button" className="btn btn-danger" onClick={onRetry} disabled={retryDisabled}>
            {retryLabel ?? "Réessayer"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
