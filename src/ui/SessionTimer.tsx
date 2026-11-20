import { useEffect, useState } from 'react';
import { formatClock } from '../evidence/annotate';

export type RunState = 'loading' | 'live' | 'paused' | 'stopped' | 'ended' | 'demo';

const LABEL: Record<RunState, string> = {
  loading: 'LOADING',
  live: 'LIVE',
  paused: 'PAUSED',
  stopped: 'STOPPED',
  ended: 'ENDED',
  demo: 'DEMO (SIMULATED)',
};

const TONE: Record<RunState, string> = {
  live: 'border-phosphor text-phosphor',
  paused: 'border-amber text-amber',
  demo: 'border-amber text-amber',
  stopped: 'border-crimson text-crimson',
  loading: 'border-phosphor-dim text-ink/80',
  ended: 'border-phosphor-dim text-ink/80',
};

interface Props {
  /** Milliseconds since the session started. Same clock as the report and the event times. */
  getElapsedMs: () => number;
  state: RunState;
}

/** Session clock with a state badge. It keeps running while paused, matching the report's session length. */
export function SessionTimer({ getElapsedMs, state }: Props) {
  const [, tick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex items-center gap-2" role="timer" aria-label="Session time">
      <span className="font-display text-3xl tabular-nums text-phosphor glow">T+{formatClock(getElapsedMs())}</span>
      <span className={`border px-2 py-0.5 text-xs uppercase tracking-wider ${TONE[state]}`}>{LABEL[state]}</span>
    </div>
  );
}
