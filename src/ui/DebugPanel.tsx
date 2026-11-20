import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getConfig, getConfigValue, resetConfig, setConfigValue, subscribeConfig } from '../fusion/configStore';

interface Slider {
  path: string;
  label: string;
  min: number;
  max: number;
  step: number;
}

const SLIDERS: Slider[] = [
  { path: 'weights.reading', label: 'weight: reading', min: 0, max: 1, step: 0.01 },
  { path: 'weights.darting', label: 'weight: darting', min: 0, max: 1, step: 0.01 },
  { path: 'weights.blink', label: 'weight: blink', min: 0, max: 1, step: 0.01 },
  { path: 'weights.dwell', label: 'weight: dwell', min: 0, max: 1, step: 0.01 },
  { path: 'weights.contradiction', label: 'weight: contradiction', min: 0, max: 1, step: 0.01 },
  { path: 'weights.latency', label: 'weight: latency', min: 0, max: 1, step: 0.01 },
  { path: 'smoothingAlpha', label: 'smoothing alpha', min: 0.05, max: 1, step: 0.01 },
  { path: 'alert.threshold', label: 'alert threshold %', min: 50, max: 99, step: 1 },
  { path: 'alert.cooldownMs', label: 'snapshot cooldown ms', min: 1000, max: 30000, step: 500 },
  { path: 'aiDetected.readingThreshold', label: 'AI: reading threshold', min: 0.2, max: 0.95, step: 0.01 },
  { path: 'aiDetected.sustainMs', label: 'AI: sustain ms', min: 1000, max: 10000, step: 250 },
  { path: 'reading.fixationMs', label: 'fixation ms', min: 1000, max: 6000, step: 100 },
  { path: 'blink.zStart', label: 'blink z start', min: 1, max: 4, step: 0.1 },
  { path: 'darting.fastVel', label: 'darting velocity deg/s', min: 50, max: 400, step: 5 },
];

export function DebugPanel({ onClose }: { onClose: () => void }) {
  useSyncExternalStore(subscribeConfig, getConfig);
  const closeRef = useRef<HTMLButtonElement>(null);

  // Opened from the keyboard (D): move focus into the panel, and give it back to where it was on close.
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    return () => prev?.focus?.();
  }, []);

  return (
    <aside
      className="panel fixed bottom-2 right-2 z-40 max-h-[80vh] w-80 overflow-y-auto border-amber p-3 text-xs"
      aria-label="Debug tuning panel"
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-display text-xl text-amber">DEBUG TUNING</h2>
        <button ref={closeRef} className="btn px-2 py-0.5 text-xs" onClick={onClose}>
          Close (D)
        </button>
      </div>
      {SLIDERS.map((s) => {
        const v = getConfigValue(s.path);
        return (
          <label key={s.path} className="mb-1.5 block">
            <span className="flex justify-between">
              <span>{s.label}</span>
              <span className="tabular-nums text-phosphor">{v}</span>
            </span>
            <input
              type="range"
              className="w-full accent-phosphor"
              min={s.min}
              max={s.max}
              step={s.step}
              value={v}
              onChange={(e) => setConfigValue(s.path, Number(e.target.value))}
            />
          </label>
        );
      })}
      <button className="btn mt-2 w-full text-xs" onClick={resetConfig}>
        Reset to defaults
      </button>
    </aside>
  );
}
