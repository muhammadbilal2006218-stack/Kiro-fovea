import type { Baseline } from '../detectors/types';
import { classifyGaze, GAZE_DIRECTIONS, GAZE_LOG_INTERVAL_MS, type GazeDirection, type GazePoint } from '../evidence/gazeLog';

/** The plot uses about five samples per second. */
export const PLOT_INTERVAL_MS = GAZE_LOG_INTERVAL_MS;
/** A longer gap between samples (pause, no face) is not counted as observed gaze time. */
export const GAZE_MAX_GAP_MS = 1000;
/** A plot point is "flagged" if it lies from this long before to this long after a flagged moment. */
export const FLAG_BEFORE_MS = 1500;
export const FLAG_AFTER_MS = 500;

export interface DirectionTime {
  direction: GazeDirection;
  ms: number;
  /** Share of observed gaze time, 0..1. */
  fraction: number;
}

export interface PlotPoint {
  tMs: number;
  ah: number;
  av: number;
  flagged: boolean;
}

/** Counts, totals and plot points only. There is no score. */
export interface GazeSummary {
  hasData: boolean;
  /** Samples left after downsampling. */
  points: number;
  /** Time covered by gaze samples. */
  observedMs: number;
  /** Always six entries, in the order left, right, center, up, down, away. */
  bins: DirectionTime[];
  awayMs: number;
  awayFraction: number;
  /** Share of observed time not directed away, or null with no data. Same definition as the calibration ratio. */
  eyeContactRatio: number | null;
  /** The subject's own eye-contact ratio from calibration, or null if it was not recorded. */
  baselineEyeContactRatio: number | null;
  plot: PlotPoint[];
}

/**
 * Turn the gaze log into direction times, away time, eye-contact ratio and plot points.
 * Input of any rate is reduced to about 5 samples per second first. Left and right are the subject's own.
 */
export function shapeGazeData(
  samples: GazePoint[],
  events: Array<{ tMs: number }>,
  baseline: Baseline | null,
): GazeSummary {
  const kept: GazePoint[] = [];
  for (const p of samples) {
    if (!Number.isFinite(p.tMs) || !Number.isFinite(p.ah) || !Number.isFinite(p.av)) continue;
    const last = kept[kept.length - 1];
    if (!last || p.tMs - last.tMs >= PLOT_INTERVAL_MS - 1) kept.push(p);
  }

  const ms: Record<GazeDirection, number> = { left: 0, right: 0, center: 0, up: 0, down: 0, away: 0 };
  for (let i = 0; i < kept.length; i++) {
    const next = kept[i + 1];
    const dt = next ? next.tMs - kept[i].tMs : PLOT_INTERVAL_MS;
    if (dt <= 0) continue;
    ms[classifyGaze(kept[i].ah, kept[i].av, baseline)] += Math.min(dt, GAZE_MAX_GAP_MS);
  }
  const observedMs = GAZE_DIRECTIONS.reduce((n, d) => n + ms[d], 0);
  const bins = GAZE_DIRECTIONS.map((direction) => ({
    direction,
    ms: ms[direction],
    fraction: observedMs > 0 ? ms[direction] / observedMs : 0,
  }));
  const awayFraction = observedMs > 0 ? ms.away / observedMs : 0;

  const plot = kept.map((p) => ({
    tMs: p.tMs,
    ah: p.ah,
    av: p.av,
    flagged: events.some((e) => p.tMs >= e.tMs - FLAG_BEFORE_MS && p.tMs <= e.tMs + FLAG_AFTER_MS),
  }));

  return {
    hasData: kept.length > 0,
    points: kept.length,
    observedMs,
    bins,
    awayMs: ms.away,
    awayFraction,
    eyeContactRatio: observedMs > 0 ? 1 - awayFraction : null,
    baselineEyeContactRatio: baseline ? baseline.eyeContactRatio : null,
    plot,
  };
}

/** Reduce a plot to at most `max` points for drawing, always keeping every flagged point. */
export function thinPlot(plot: PlotPoint[], max: number): PlotPoint[] {
  if (plot.length <= max) return plot;
  const stride = Math.ceil(plot.length / max);
  return plot.filter((p, i) => p.flagged || i % stride === 0);
}
