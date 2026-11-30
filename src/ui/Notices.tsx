import type { BadKind, Compat, Quality } from './contract';

/**
 * Lists what this browser cannot do. The speech message is included only when `speechEnabled` is true,
 * so people who did not ask for speech analysis are not told about it.
 */
export function CompatNotice({ compat, speechEnabled = false }: { compat: Compat; speechEnabled?: boolean }) {
  const problems = speechEnabled && compat.speechProblem ? [...compat.problems, compat.speechProblem] : compat.problems;
  if (problems.length === 0) return null;
  return (
    <div role="status" className="panel border-amber p-3 text-sm">
      <p className="font-display text-xl text-amber">COMPATIBILITY NOTICE</p>
      <ul className="mt-1 list-disc pl-5">
        {problems.map((p) => (
          <li key={p}>{p}</li>
        ))}
      </ul>
    </div>
  );
}

/** What to show, and what to try, when the picture is too dark or too blurry. Not an accusation. */
export const QUALITY_TEXT: Record<BadKind, { title: string; spoken: string; hint: string }> = {
  dark: {
    title: 'VIDEO TOO DARK',
    spoken: 'Video too dark.',
    hint: 'Check that the lens cover is off and the room is lit. For a shared window, make sure it is not minimized and is not showing protected content.',
  },
  blurry: {
    title: 'VIDEO TOO BLURRY',
    spoken: 'Video too blurry.',
    hint: 'Wait a moment for the camera to focus, and check that the lens is clean. For a shared window, make sure it is not minimized.',
  },
};

/** Spoken once through the polite live region when the state changes. */
export function qualityAnnouncement(q: Quality): string {
  if (q === 'ok') return 'Video quality is back to normal. Analysis continues.';
  return `${QUALITY_TEXT[q].spoken} Analysis is on hold. ${QUALITY_TEXT[q].hint}`;
}

/**
 * Shown on the calibration and dashboard screens while the video is unusable. It has no live-region role on
 * purpose: the change is announced once, politely, by the page's own status region, so it is not read twice.
 */
export function QualityNotice({ kind }: { kind: BadKind }) {
  const t = QUALITY_TEXT[kind];
  return (
    <div className="panel border-amber p-3 text-sm" data-quality={kind}>
      <p className="font-display text-xl text-amber">{t.title}</p>
      <p className="mt-1">{t.hint}</p>
      <p className="mt-1 text-xs text-ink/80">
        Analysis is on hold until the picture recovers, and nothing is flagged in the meantime. The baseline is not
        affected once it has been measured.
      </p>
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

/**
 * A short amber note. By default it is a live region, so a change is read out. Pass live={false} for text that
 * changes all the time (such as a running percentage). Screen-reader users get meaningful changes from the
 * band and alert announcements instead.
 */
export function InfoNote({ children, live = true }: { children: React.ReactNode; live?: boolean }) {
  return (
    <p role={live ? 'status' : undefined} className="border border-amber px-3 py-2 text-sm text-amber">
      {children}
    </p>
  );
}
