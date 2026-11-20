import type { Delegate, LoopStats, TrackOutput } from './contract';

interface Props {
  track: TrackOutput | null;
  stats: LoopStats | null;
  delegate: Delegate | null;
}

const Row = ({ k, v }: { k: string; v: string }) => (
  <div className="flex justify-between border-b border-phosphor-dim/40 py-1">
    <dt className="text-ink/80">{k}</dt>
    <dd className="text-phosphor glow tabular-nums">{v}</dd>
  </div>
);

export function TelemetryPanel({ track, stats, delegate }: Props) {
  const t = track?.telemetry;
  const status =
    track?.status === 'calibrating'
      ? `CALIBRATING BASELINE ${Math.round((track.calibration ?? 0) * 100)}%`
      : track?.status === 'no-subject'
        ? 'NO SUBJECT'
        : track?.status === 'tracking'
          ? track.locked
            ? 'SUBJECT LOCKED'
            : 'TRACKING'
          : 'IDLE';
  return (
    <section className="panel p-3" aria-label="Telemetry">
      <h2 className="font-display text-2xl text-phosphor glow">TELEMETRY</h2>
      <p className="mb-2 text-sm" aria-live="polite">
        {status}
      </p>
      <dl className="text-sm">
        <Row k="BLINK RATE" v={t ? `${t.blinkRatePerMin.toFixed(1)} /min` : '--'} />
        <Row k="GAZE X" v={t ? t.gx.toFixed(2) : '--'} />
        <Row k="GAZE Y" v={t ? t.gy.toFixed(2) : '--'} />
        <Row k="SACCADES" v={t ? String(t.saccades) : '--'} />
        <Row k="OFF-SCREEN DWELL" v={t ? `${(t.offScreenMs / 1000).toFixed(1)} s` : '--'} />
        <Row k="FPS" v={stats ? `${stats.fps} (target ${stats.targetFps})` : '--'} />
        <Row k="LATENCY" v={stats ? `${stats.latencyMs.toFixed(1)} ms` : '--'} />
        <Row k="DELEGATE" v={delegate ? (delegate === 'CPU' ? 'CPU MODE' : 'GPU') : '--'} />
      </dl>
      {stats?.targetFps === 15 && (
        <p className="mt-2 text-sm text-amber">LOW FRAME RATE: running at 15 FPS to keep up.</p>
      )}
    </section>
  );
}
