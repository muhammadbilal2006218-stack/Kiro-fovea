import type { CalibrationStep } from './CalibrationPanel';

/**
 * Text for the polite screen-reader announcement on the calibration screen.
 *
 * The progress ring and the visible line change about ten times a second. A live region that followed them
 * would be read out again and again and could hide an alert. This text changes only when the step changes or
 * when progress passes 25%, 50% or 75%. "Calibration complete" is announced separately by the app, so the
 * measuring text never reaches 100%.
 */
export function calibrationAnnouncement(step: CalibrationStep, pct: number): string {
  if (step === 'loading') return 'Loading the tracking model.';
  if (step === 'video') return 'On hold: waiting for usable video. The measurement restarts when the picture recovers.';
  if (step === 'waiting') return 'No subject: face the camera so both eyes are visible.';
  const clamped = Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
  const quarter = Math.min(75, Math.floor(clamped / 25) * 25);
  return quarter === 0 ? 'Measuring baseline.' : `Measuring baseline: ${quarter} percent.`;
}
