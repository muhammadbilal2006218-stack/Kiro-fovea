import { useEffect, useState } from 'react';
import { ALERT_LABEL } from '../evidence/labels';
import type { AlertType } from './contract';

const SHOW_MS = 3500;

/**
 * Crimson alert stamp over the video stage. The 600 ms glitch plays on mount (keyed by event id)
 * and is replaced by a static stamp under prefers-reduced-motion. Decorative: AlertBanner carries
 * the text alternative, so this is hidden from assistive tech.
 *
 * The labels are long ("POSSIBLE INCONSISTENCY"), so the type scales with the screen and the text may
 * wrap onto two lines inside the stage instead of overflowing it.
 */
export function Stamp({ alert }: { alert: { id: string; type: AlertType } | null }) {
  const [shown, setShown] = useState<{ id: string; type: AlertType } | null>(null);

  useEffect(() => {
    if (!alert) return;
    setShown(alert);
    const t = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [alert]);

  if (!shown) return null;
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center p-2">
      <div
        key={shown.id}
        className="stamp max-w-full border-4 border-overlay-danger bg-scrim/80 px-3 py-1 text-center font-display text-3xl leading-tight tracking-wider text-overlay-danger sm:px-6 sm:text-5xl sm:tracking-widest lg:text-6xl"
      >
        {ALERT_LABEL[shown.type]}
      </div>
    </div>
  );
}
