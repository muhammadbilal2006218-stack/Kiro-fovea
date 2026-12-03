import { uiColors as colors } from '../theme/tokens';
import { calibrationAnnouncement } from './announce';

/** 'video' means the picture is too dark or too blurry: the measurement is on hold and the notice explains why. */
export type CalibrationStep = 'loading' | 'waiting' | 'measuring' | 'video';

interface Props {
  /** The tracker's calibration value, 0..1. */
  progress: number;
  step: CalibrationStep;
  speechEnabled: boolean;
  demo: boolean;
  onCancel: () => void;
}

const R = 80;
const CIRC = 2 * Math.PI * R;

/** Dedicated calibration view: progress ring plus what the person being measured should do. */
export function CalibrationPanel({ progress, step, speechEnabled, demo, onCancel }: Props) {
  const p = Math.min(1, Math.max(0, progress));
  const pct = Math.round(p * 100);
  const status =
    step === 'loading'
      ? 'LOADING TRACKING MODEL...'
      : step === 'video'
        ? 'ON HOLD: waiting for usable video. The measurement restarts when the picture recovers.'
        : step === 'waiting'
          ? 'NO SUBJECT: face the camera so both eyes are visible.'
          : `MEASURING BASELINE ${pct}%`;

  return (
    <section className="panel p-4" aria-label="Calibration">
      <h2 className="font-display text-2xl text-phosphor glow">BASELINE</h2>

      <div
        className="mx-auto my-3 aspect-square w-full max-w-[220px]"
        role="progressbar"
        aria-label="Calibration progress"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={step === 'loading' ? undefined : pct}
        aria-valuetext={status}
      >
        <svg viewBox="0 0 200 200" className="h-full w-full" aria-hidden="true">
          <circle cx="100" cy="100" r={R} fill="none" stroke={colors['phosphor-dim']} strokeWidth="10" opacity="0.4" />
          <circle
            cx="100"
            cy="100"
            r={R}
            fill="none"
            stroke={step === 'waiting' || step === 'video' ? colors.amber : colors.phosphor}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={CIRC}
            strokeDashoffset={CIRC * (1 - p)}
            transform="rotate(-90 100 100)"
            className="transition-[stroke-dashoffset] duration-150 motion-reduce:transition-none"
          />
          <text x="100" y="112" textAnchor="middle" fontSize="44" fill={colors.phosphor} fontFamily="VT323, monospace">
            {step === 'loading' ? '...' : `${pct}%`}
          </text>
        </svg>
      </div>

      {/* The line below is for the eye. It changes ten times a second, so it is not a live region. */}
      <p className={`text-center text-sm ${step === 'waiting' || step === 'video' ? 'text-amber' : 'text-ink'}`}>{status}</p>
      {/* Screen readers get a short text that changes only with the step or at 25%, 50% and 75%. */}
      <p className="sr-only" role="status">
        {calibrationAnnouncement(step, pct)}
      </p>

      <p className="mt-3 text-sm text-ink/80">About 10 seconds. Please:</p>
      <ul className="mt-1 list-disc pl-5 text-sm">
        <li>Look at the screen as you normally would.</li>
        <li>Blink naturally.</li>
        <li>Stay in frame with your face lit.</li>
      </ul>
      <p className="mt-3 text-xs text-ink/80">
        Fovea records this person&apos;s own blink rate and gaze spread. Every later threshold is relative to it. No scores
        or alerts are produced until it finishes.
      </p>
      <p className="mt-2 text-xs text-ink/80">
        {demo
          ? 'Demo mode never uses a microphone.'
          : speechEnabled
            ? 'Speech analysis is on. Speech pace is recorded only if the person speaks during these 10 seconds.'
            : 'Speech analysis is off, so speech pace is not measured.'}
      </p>
      {demo && (
        <p role="note" className="mt-3 border border-amber px-2 py-1 text-sm text-amber">
          SIMULATED SUBJECT: this is a scripted demo, not a real person.
        </p>
      )}

      <button className="btn btn-alert mt-4 w-full" onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}
