import type { Compat } from './contract';

export function CompatNotice({ compat }: { compat: Compat }) {
  if (compat.ok) return null;
  return (
    <div role="status" className="panel border-amber p-3 text-sm">
      <p className="font-display text-xl text-amber">COMPATIBILITY NOTICE</p>
      <ul className="mt-1 list-disc pl-5">
        {compat.problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

interface ErrorStateProps {
  message: string;
  onRetry?: () => void;
  /** Heading. Defaults to the capture fault heading. */
  title?: string;
  retryLabel?: string;
}

export function ErrorState({ message, onRetry, title = 'SIGNAL FAULT', retryLabel = 'Retry' }: ErrorStateProps) {
  return (
    <div role="alert" className="panel border-crimson p-4">
      <p className="font-display text-2xl text-crimson">{title}</p>
      <p className="mt-1 text-sm">{message}</p>
      {onRetry && (
        <button className="btn btn-alert mt-3" onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  );
}

export function InfoNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="border border-amber px-3 py-2 text-sm text-amber">
      {children}
    </p>
  );
}
