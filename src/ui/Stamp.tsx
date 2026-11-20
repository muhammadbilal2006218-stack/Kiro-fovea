import { useEffect, useState } from 'react';
import type { AlertType } from './contract';

const TEXT: Record<AlertType, string> = { AI_DETECTED: 'AI DETECTED', FALSE: 'FALSE' };
const SHOW_MS = 3500;

/**
 * Crimson alert stamp over the video stage. The 600 ms glitch plays on mount (keyed by event id)
 * and is replaced by a static stamp under prefers-reduced-motion. Decorative: AlertBanner carries
 * the text alternative, so this is hidden from assistive tech.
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
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div
        key={shown.id}
        className="stamp border-4 border-crimson bg-void/70 px-6 py-1 font-display text-6xl tracking-widest text-crimson sm:text-7xl"
      >
        {TEXT[shown.type]}
      </div>
    </div>
  );
}
