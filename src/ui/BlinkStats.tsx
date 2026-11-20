import type { EngineState, GazeSample, TrackOutput } from './contract';

interface Props {
  track: TrackOutput | null;
  engine: EngineState | null;
  /** The live sample buffer, used only to count blinks in a short recent window. */
  getSamples: () => GazeSample[];
  simulated: boolean;
}

const WINDOW_MS = 20000;

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between border-b border-phosphor-dim/40 py-1">
    <dt className="text-ink/80">{k}</dt>
    <dd className="tabular-nums text-phosphor glow">{v}</dd>
  </div>
);

/** Blink statistics from data the tracker already provides. Nothing is computed from video here. */
export function BlinkStats({ track, engine, getSamples, simulated }: Props) {
  const rate = track?.telemetry.blinkRatePerMin ?? null;
  const base = track?.baseline?.blinkRatePerMin ?? null;
  const diff = rate !== null && base !== null ? rate - base : null;
  const openness = track?.sample?.openness ?? null;

  const samples = getSamples();
  const last = samples[samples.length - 1];
  const recent = last ? samples.filter((s) => s.blink && last.t - s.t <= WINDOW_MS).length : null;

  const spike = Math.round((engine?.signals.blink ?? 0) * 100);

  return (
    <section className="panel p-3" aria-label="Blink statistics">
      <h2 className="font-display text-2xl text-phosphor glow">BLINKS</h2>
      {simulated && <p className="text-xs text-amber">SIMULATED DATA</p>}
      <dl className="mt-1 text-sm">
        <Row k="RATE NOW" v={rate === null ? '--' : `${rate.toFixed(1)} /min`} />
        <Row k="BASELINE" v={base === null ? (track ? 'calibrating' : '--') : `${base.toFixed(1)} /min`} />
        <Row k="DIFFERENCE" v={diff === null ? '--' : `${diff >= 0 ? '+' : ''}${diff.toFixed(1)} /min`} />
        <Row k="LAST 20 S" v={recent === null ? '--' : `${recent} ${recent === 1 ? 'blink' : 'blinks'}`} />
        <Row k="EYE OPENNESS" v={openness === null ? '--' : `${Math.round(openness * 100)}%`} />
      </dl>

      <div className="mt-3">
        <div className="flex justify-between text-xs text-ink/80">
          <span id="blink-spike-label">BLINK-SPIKE SIGNAL</span>
          <span className="tabular-nums">{spike}%</span>
        </div>
        <div
          className="mt-1 h-2 w-full border border-phosphor-dim"
          role="meter"
          aria-labelledby="blink-spike-label"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={spike}
        >
          <div className="h-full bg-amber" style={{ width: `${spike}%` }} />
        </div>
      </div>

      <p className="mt-2 text-xs text-ink/80">
        The rate is noisy in the first minute. The spike signal compares the live rate with this person&apos;s own
        baseline, not a fixed number.
      </p>
    </section>
  );
}
