// Debug-only view of the fusion engine's live state. Pure: no DOM, no clock.
// It shows what EngineState reports. It does NOT evaluate the alert gate: that decision is made only
// in src/fusion/alertGate.ts, and this module never reads cfg.alert or compares confidence to a threshold.
import { readingSignals } from '../../detectors/reading';
import type { Baseline, GazeSample, SignalId } from '../../detectors/types';
import type { AlertEvent, EngineState } from '../../fusion/engine';
import { getConfig } from '../../fusion/configStore';
import type { WeightedId } from '../../fusion/fuse';
import { isSustained, neutralTypeOf } from '../adapt/alertMap';

/** Values on the 0..1 scale are highlighted when strictly above this. */
export const HOT_ABOVE = 0.5;

export interface Row {
  /** Stable key, also the name used in recordings. */
  id: string;
  label: string;
  text: string;
  /** Above HOT_ABOVE (0..1 values only). */
  hot: boolean;
}

/** Leaf signals in the order the engine lists them, with a plain description. */
export const SIGNAL_ROWS: ReadonlyArray<{ id: SignalId; label: string }> = [
  { id: 'rhythm', label: 'rhythm (reading rhythm)' },
  { id: 'fixation', label: 'fixation' },
  { id: 'eyeContact', label: 'eyeContact (reduced eye contact)' },
  { id: 'regularity', label: 'regularity (return-sweep regularity)' },
  { id: 'darting', label: 'darting' },
  { id: 'blink', label: 'blink (blink spike)' },
  { id: 'dwell', label: 'dwell (off-screen dwell)' },
  { id: 'contradiction', label: 'contradiction (speech)' },
  { id: 'latency', label: 'latency (speech pause)' },
];

export const CONTRIBUTION_ROWS: ReadonlyArray<WeightedId> = [
  'reading',
  'darting',
  'blink',
  'dwell',
  'contradiction',
  'latency',
];

const NA = 'n/a';
const f2 = (n: number) => (Number.isFinite(n) ? n.toFixed(2) : NA);
const f1 = (n: number) => (Number.isFinite(n) ? n.toFixed(1) : NA);

/** 0..1 value row with the amber highlight rule. */
function unit(id: string, label: string, v: number | null): Row {
  if (v === null || !Number.isFinite(v)) return { id, label, text: NA, hot: false };
  const hot = v > HOT_ABOVE;
  return { id, label, text: `${f2(v)}${hot ? ' \u25B2' : ''}`, hot };
}

/**
 * Neutral band label. The engine's own band names are not repeated in cv source: the middle band is
 * the default branch.
 */
export function bandLabel(band: EngineState['band']): string {
  return band === 'NORMAL' ? 'normal' : band === 'ALERT' ? 'high' : 'elevated';
}

/** Confidence, signals, reading cycles and contribution rows. `e` null before the first frame. */
export function signalRows(e: EngineState | null, cycles: number | null): Row[] {
  const rows: Row[] = [];
  rows.push({ id: 'smoothed', label: 'confidence, smoothed (0-100)', text: e ? f1(e.smoothed) : NA, hot: false });
  rows.push({ id: 'raw', label: 'confidence, raw (0-100)', text: e ? f1(e.raw) : NA, hot: false });
  rows.push({ id: 'band', label: 'band', text: e ? bandLabel(e.band) : NA, hot: false });
  rows.push(unit('reading', 'reading (composite 0-1)', e ? e.reading : null));
  for (const s of SIGNAL_ROWS) rows.push(unit(s.id, s.label, e ? e.signals[s.id] : null));
  rows.push({
    id: 'cycles',
    label: 'reading cycles in window (recomputed, see note)',
    text: cycles === null ? NA : String(cycles),
    hot: false,
  });
  for (const id of CONTRIBUTION_ROWS) {
    rows.push({ id: `points_${id}`, label: `points: ${id}`, text: e ? f1(e.contributions[id]) : NA, hot: false });
  }
  return rows;
}

/** What the harness has seen the gate let through this session (from EngineState.alert). */
export class GateLog {
  count = 0;
  lastAtMs: number | null = null;
  lastType: string | null = null;

  reset(): void {
    this.count = 0;
    this.lastAtMs = null;
    this.lastType = null;
  }

  /** Call once per frame with EngineState.alert. */
  observe(alert: AlertEvent | null): void {
    if (!alert) return;
    this.count += 1;
    this.lastAtMs = alert.tMs;
    this.lastType = neutralTypeOf(alert.type);
  }
}

/** Alert gate state as the engine reports it. Nothing here decides anything. */
export function gateRows(e: EngineState | null, log: GateLog, nowMs: number | null): Row[] {
  const row = (id: string, label: string, text: string): Row => ({ id, label, text, hot: false });
  if (!e) {
    return ['engine_active', 'categories', 'sustained_ai', 'sustained_move', 'alert_now', 'alerts_seen', 'forced'].map((id) =>
      row(id, id, NA),
    );
  }
  const since = log.lastAtMs !== null && nowMs !== null ? `${((nowMs - log.lastAtMs) / 1000).toFixed(1)} s ago` : 'never';
  return [
    row('engine_active', 'engine active (calibrated, subject present)', e.active ? 'yes' : e.calibrating ? 'no (calibrating)' : 'no'),
    row('categories', 'categories active', e.categories.length ? e.categories.join(', ') : 'none'),
    row('sustained_ai', 'sustained: possible_off_screen_reading', isSustained('possible_off_screen_reading', e) ? 'yes' : 'no'),
    row('sustained_move', 'sustained: unusual_movement_pattern', isSustained('unusual_movement_pattern', e) ? 'yes' : 'no'),
    row('alert_now', 'alert passed the gate this frame', e.alert ? neutralTypeOf(e.alert.type) : 'no'),
    row('alerts_seen', 'alerts passed the gate this session', `${log.count}, last ${since}${log.lastType ? ` (${log.lastType})` : ''}`),
    row('forced', 'forced scenario (debug/demo)', e.forced ? neutralTypeOf(e.forced) : 'no'),
  ];
}

/**
 * Number of line-reading cycles in the engine's reading window. EngineState does not expose it
 * (only rhythm = cycles / fullCycles, capped at 1), so it is recomputed with the existing detector
 * on the same samples and the live config. Read-only; the engine does not use this value.
 */
export function readingCycles(samples: GazeSample[], baseline: Baseline | null, nowMs: number): number | null {
  if (!baseline) return null;
  return readingSignals(samples, baseline, nowMs, getConfig()).cycles;
}
