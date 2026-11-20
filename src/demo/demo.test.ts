import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG as CFG } from '../fusion/config';
import { Engine, type AlertEvent } from '../fusion/engine';
import { DemoPlayer } from './player';
import { buildScenario, phaseAt } from './scenario';
import { faceLandmarks } from './synthFace';
import { sample } from './synthetic';
import { RIGHT_EYE } from '../tracking/landmarks';

interface Run {
  alerts: AlertEvent[];
  bands: { t: number; band: string; smoothed: number }[];
  lines: string[];
  doneAt: number | null;
  calibratingAt5s: boolean;
}

function play(base = 0): Run {
  const sc = buildScenario();
  const engine = new Engine(() => CFG);
  const lines: string[] = [];
  const player = new DemoPlayer(sc, engine, base, (t) => lines.push(t));
  const run: Run = { alerts: [], bands: [], lines, doneAt: null, calibratingAt5s: false };
  for (let now = base; now <= base + sc.durationMs + 200; now += 33) {
    const r = player.advance(now);
    run.alerts.push(...r.alerts);
    if (r.engine) {
      run.bands.push({ t: r.t - base, band: r.engine.band, smoothed: r.engine.smoothed });
      if (Math.abs(r.t - base - 5000) < 40) run.calibratingAt5s = r.engine.calibrating;
    }
    if (r.done && run.doneAt === null) run.doneAt = now - base;
  }
  return run;
}

describe('demo scenario', () => {
  const sc = buildScenario();

  it('fits the 90 second judging budget', () => {
    expect(sc.durationMs).toBeLessThan(90000);
    expect(sc.samples[sc.samples.length - 1].t).toBeLessThanOrEqual(sc.durationMs);
  });

  it('is deterministic', () => {
    const a = play();
    const b = play();
    expect(a.alerts.map((x) => [x.type, Math.round(x.tMs)])).toEqual(b.alerts.map((x) => [x.type, Math.round(x.tMs)]));
  });

  it('shows the full flow: calibration, yellow, AI DETECTED, then FALSE', () => {
    const run = play();
    expect(run.calibratingAt5s).toBe(true);
    expect(run.alerts.map((a) => a.type)).toEqual(['AI_DETECTED', 'FALSE']);

    const [ai, fl] = run.alerts;
    expect(ai.tMs).toBeGreaterThan(16000);
    expect(ai.tMs).toBeLessThan(30000);
    expect(fl.tMs).toBeGreaterThan(39000);
    expect(fl.tMs).toBeLessThan(48000);
    expect(fl.contradiction?.earlier).toContain('5 years');
    expect(fl.contradiction?.later).toContain('8 years');
    expect(run.lines).toHaveLength(2);

    // Yellow, then red, are visible before the first alert.
    const beforeAi = run.bands.filter((b) => b.t < ai.tMs);
    expect(beforeAi.some((b) => b.band === 'SUSPICIOUS')).toBe(true);
    expect(run.bands.some((b) => b.band === 'ALERT')).toBe(true);
  });

  it('never alerts during calibration and never below 75%', () => {
    const run = play();
    for (const a of run.alerts) {
      expect(a.tMs).toBeGreaterThan(sc.calibrationMs);
      expect(a.confidence).toBeGreaterThan(75);
      expect(a.manual).toBe(false);
    }
  });

  it('works on a shifted clock (as in the app)', () => {
    const run = play(123456);
    expect(run.alerts.map((a) => a.type)).toEqual(['AI_DETECTED', 'FALSE']);
    expect(run.doneAt).not.toBeNull();
  });

  it('reports a phase label for every moment', () => {
    expect(phaseAt(sc, 0)).toMatch(/CALIBRATING/);
    expect(phaseAt(sc, 20000)).toMatch(/LINE-READING/);
    expect(phaseAt(sc, 45000)).toMatch(/CONTRADICTION/);
  });
});

describe('synthetic landmarks', () => {
  it('place the iris inside the eye and move it with gaze', () => {
    const left = faceLandmarks(sample(0, -20, 0));
    const right = faceLandmarks(sample(0, 20, 0));
    expect(right[RIGHT_EYE.iris].x).toBeGreaterThan(left[RIGHT_EYE.iris].x);
    expect(left).toHaveLength(478);
  });
  it('close the eye on a blink', () => {
    const openLm = faceLandmarks(sample(0, 0, 0, false));
    const shut = faceLandmarks(sample(0, 0, 0, true));
    const height = (lm: ReturnType<typeof faceLandmarks>) => {
      const ys = RIGHT_EYE.contour.map((i) => lm[i].y);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(height(shut)).toBeLessThan(height(openLm));
  });
});
