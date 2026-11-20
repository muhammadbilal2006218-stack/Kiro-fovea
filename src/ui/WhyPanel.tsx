import { WEIGHTED_IDS } from '../fusion/fuse';
import type { EngineState, WeightedId } from './contract';

const LABEL: Record<WeightedId, string> = {
  reading: 'Reading pattern',
  darting: 'Gaze darting',
  blink: 'Blink-rate spike',
  dwell: 'Off-camera dwell',
  contradiction: 'Contradiction',
  latency: 'Speech latency',
};

const SPEECH_IDS: WeightedId[] = ['contradiction', 'latency'];

const SUB: { id: keyof EngineState['signals']; label: string }[] = [
  { id: 'rhythm', label: 'line-reading rhythm' },
  { id: 'fixation', label: 'off-camera fixation' },
  { id: 'eyeContact', label: 'eye-contact drop' },
  { id: 'regularity', label: 'saccade regularity' },
];

interface Props {
  state: EngineState;
  /** True when speech analysis is on, or when Demo Mode supplies its scripted transcript. */
  speechActive: boolean;
}

export function WhyPanel({ state, speechActive }: Props) {
  return (
    <details className="panel p-3">
      <summary className="cursor-pointer font-display text-2xl text-phosphor glow">WHY?</summary>
      <table className="mt-2 w-full text-sm">
        <caption className="sr-only">Live contribution of each signal to the confidence score</caption>
        <thead>
          <tr className="text-left text-ink/80">
            <th scope="col" className="py-1">Signal</th>
            <th scope="col" className="py-1 text-right">Points</th>
          </tr>
        </thead>
        <tbody>
          {WEIGHTED_IDS.map((id) => {
            const disabled = !speechActive && SPEECH_IDS.includes(id);
            return (
              <tr key={id} className="border-t border-phosphor-dim/40">
                <th scope="row" className={`py-1 text-left font-normal ${disabled ? 'text-ink/60' : ''}`}>
                  {LABEL[id]}
                </th>
                {disabled ? (
                  <td className="py-1 text-right text-ink/60">disabled (speech off)</td>
                ) : (
                  <td className="py-1 text-right tabular-nums text-phosphor">{state.contributions[id].toFixed(1)}</td>
                )}
              </tr>
            );
          })}
          <tr className="border-t border-phosphor">
            <th scope="row" className="py-1 text-left">Raw confidence</th>
            <td className="py-1 text-right tabular-nums text-phosphor">{state.raw.toFixed(1)}</td>
          </tr>
          <tr>
            <th scope="row" className="py-1 text-left">Smoothed (shown)</th>
            <td className="py-1 text-right tabular-nums text-phosphor">{state.smoothed.toFixed(1)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs text-ink/80">
        Reading score {Math.round(state.reading * 100)}% from:{' '}
        {SUB.map((s) => `${s.label} ${Math.round(state.signals[s.id] * 100)}%`).join(', ')}.
      </p>
      <p className="mt-1 text-xs text-ink/80">
        Active categories: {state.categories.length ? state.categories.join(', ') : 'none'}. An alert needs
        smoothed confidence above 75% and at least two categories.
      </p>
    </details>
  );
}
