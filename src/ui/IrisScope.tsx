import { useEffect, useRef, useState } from 'react';
import type { Band, GazeSample } from './contract';
import { useReducedMotion } from './useReducedMotion';
import { uiColors as colors } from '../theme/tokens';
import { initialDirectionFilter, stepDirectionFilter, type LiveHorizontalDirection } from '../tracking/directionFilter';

interface Props {
  sample: GazeSample | null;
  calibrating: boolean;
  /** A blink closes the pupil more strongly than openness alone. */
  band: Band;
  /** Keep the abstract pupil aligned with source pixels when that source is mirrored. */
  frameMirrored?: boolean;
  /** False during calibration, tracking loss or unusable video. */
  trackingAvailable?: boolean;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const RING_COLOR = { NORMAL: colors.phosphor, SUSPICIOUS: colors.amber, ALERT: colors.crimson } as const;

/** Large circular iris-scope. The pupil dilates with detected eye openness. */
export function IrisScope({ sample, calibrating, band, frameMirrored = false, trackingAvailable }: Props) {
  const reduced = useReducedMotion();
  const directionState = useRef(initialDirectionFilter());
  const [direction, setDirection] = useState<LiveHorizontalDirection>('unavailable');
  const available = trackingAvailable ?? (!calibrating && sample !== null);
  useEffect(() => {
    const next = stepDirectionFilter(directionState.current, sample?.ah ?? null, sample?.t ?? performance.now(), available);
    directionState.current = next;
    setDirection(next.direction);
  }, [available, sample?.ah, sample?.t]);
  const openness = sample ? clamp(sample.openness, 0, 1.2) : 0.5;
  const pupil = 12 + openness * 26;
  const gx = sample ? clamp(frameMirrored ? -sample.gx : sample.gx, -1, 1) * 22 : 0;
  const gy = sample ? clamp(sample.gy, -1, 1) * 16 : 0;
  const ring = calibrating ? colors['phosphor-dim'] : RING_COLOR[band];
  const ticks = Array.from({ length: 36 }, (_, i) => i * 10);
  const label = sample
    ? `Iris scope. Live horizontal direction ${direction}. Eye openness ${Math.round(openness * 100)} percent.`
    : 'Iris scope. Direction unavailable. No subject.';

  return (
    <section className="panel p-3" aria-label="Iris scope">
      <h2 className="font-display text-2xl text-phosphor glow">IRIS SCOPE</h2>
      <div className="relative mx-auto aspect-square w-full max-w-[260px]" role="img" aria-label={label}>
        <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" aria-hidden="true">
          <circle cx="100" cy="100" r="94" fill="none" stroke={ring} strokeWidth="2" />
          <circle cx="100" cy="100" r="86" fill="none" stroke={colors['phosphor-dim']} strokeWidth="1" strokeDasharray="2 4" />
          {ticks.map((a) => (
            <line
              key={a}
              x1="100"
              y1="8"
              x2="100"
              y2={a % 90 === 0 ? 20 : 14}
              stroke={colors['phosphor-dim']}
              strokeWidth="1"
              transform={`rotate(${a} 100 100)`}
            />
          ))}
          {/* iris */}
          <circle cx="100" cy="100" r="58" fill={colors.panel} stroke={colors.phosphor} strokeWidth="1.5" />
          {Array.from({ length: 24 }, (_, i) => (
            <line
              key={i}
              x1="100"
              y1="46"
              x2="100"
              y2="74"
              stroke={colors['phosphor-dim']}
              strokeWidth="1"
              transform={`rotate(${i * 15} 100 100)`}
            />
          ))}
          {/* pupil: radius follows eye openness */}
          <circle
            cx={100 + gx}
            cy={100 + gy}
            r={pupil}
            fill={colors.void}
            stroke={colors.phosphor}
            strokeWidth="1.5"
            style={{ transition: reduced ? 'none' : 'r 90ms linear, cx 90ms linear, cy 90ms linear' }}
          />
          <line x1="86" y1="100" x2="114" y2="100" stroke={colors.phosphor} strokeWidth="1" opacity="0.6" />
          <line x1="100" y1="86" x2="100" y2="114" stroke={colors.phosphor} strokeWidth="1" opacity="0.6" />
        </svg>
        {/* radar sweep: turns off under reduced motion */}
        <svg
          viewBox="0 0 200 200"
          className="absolute inset-0 h-full w-full motion-safe:animate-[spin_6s_linear_infinite] motion-reduce:hidden"
          aria-hidden="true"
        >
          <path d="M100 100 L100 8 A92 92 0 0 1 130 12 Z" fill={ring} opacity="0.14" />
          <line x1="100" y1="100" x2="100" y2="8" stroke={ring} strokeWidth="1" opacity="0.6" />
        </svg>
      </div>
      <p className="mt-1 text-center text-xs text-ink/80">
        DIRECTION {direction.toUpperCase()} &nbsp; OPENNESS {sample ? `${Math.round(openness * 100)}%` : '--'}
      </p>
    </section>
  );
}
