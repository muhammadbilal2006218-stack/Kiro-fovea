import { formatClock } from '../evidence/annotate';
import type { AlertEvent } from './contract';

const LABEL = { AI_DETECTED: 'AI DETECTED', FALSE: 'FALSE' } as const;
const WHY = {
  AI_DETECTED: 'Gaze pattern is consistent with reading from a script.',
  FALSE: 'A stress or inconsistency indicator coincided with visual signals.',
} as const;

/** Text alternative for alerts (aria-live) plus a visible log of the latest ones. */
export function AlertBanner({ alerts, originMs }: { alerts: AlertEvent[]; originMs: number }) {
  const last = alerts[alerts.length - 1];
  return (
    <section aria-label="Alerts" className="panel p-3">
      <h2 className="font-display text-2xl text-phosphor glow">ALERTS</h2>
      <div role="alert" aria-live="assertive" aria-atomic="true" className="text-sm">
        {last ? (
          <p className="text-crimson">
            {LABEL[last.type]} at {Math.round(last.confidence)}%. {WHY[last.type]}
            {last.manual ? ' (MANUAL SCENARIO)' : ''}
          </p>
        ) : (
          <p className="text-ink/80">No alerts.</p>
        )}
      </div>
      {alerts.length > 1 && (
        <ul className="mt-2 text-xs text-ink/80">
          {alerts
            .slice(-5)
            .reverse()
            .map((a) => (
              <li key={a.id}>
                {LABEL[a.type]} {Math.round(a.confidence)}% at T+{formatClock(a.tMs - originMs)}
              </li>
            ))}
        </ul>
      )}
    </section>
  );
}
