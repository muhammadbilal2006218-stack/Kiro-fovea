# Detection Engine: Requirements

Detectors for "AI DETECTED" (reading) and "FALSE" (stress/inconsistency), plus speech claim analysis.

## Acceptance criteria (EARS)

### Reading ("AI DETECTED")
1. THE reading detector SHALL output four signals, each normalized 0 to 1: line-reading saccade rhythm, off-camera fixation, eye-contact reduction, and saccade-interval regularity.
2. WHEN horizontal gaze velocity shows repeated left-to-right drifts each ended by a fast return sweep within a sliding 6 to 10 s window, THE rhythm signal SHALL rise toward 1.
3. WHEN gaze stays outside the on-screen region for more than 2.5 s toward a consistent region, THE fixation signal SHALL rise toward 1.
4. WHEN the eye-contact ratio falls below the baseline ratio, THE eye-contact signal SHALL scale with the relative drop.
5. WHEN saccade-interval variance is low relative to the baseline, THE regularity signal SHALL rise toward 1.
6. THE system SHALL fire AI DETECTED only after the weighted reading score has stayed above its threshold for at least 4 continuous seconds.

### Stress ("FALSE")
7. WHEN high-velocity saccades occur without reading rhythm, THE darting signal SHALL rise toward 1.
8. WHEN the blink-rate z-score against baseline exceeds 2, THE blink signal SHALL be above 0 and reach 1 at z >= 4.
9. WHEN a new factual claim (number, year, or "I have/never/always" statement) conflicts with an earlier claim on the same entity or number, THE system SHALL raise a contradiction flag with both quoted lines.
10. WHEN the pause before answering exceeds the baseline cadence by the configured margin, THE latency signal SHALL be raised as a minor signal.
11. THE system SHALL fire FALSE only when a contradiction or stress cluster coincides with at least one visual signal.

### Degraded modes
12. IF no transcript is available, THEN THE engine SHALL run on visual signals only and the UI SHALL state "NO TRANSCRIPT: VISUAL SIGNALS ONLY".
13. IF speech recognition ends, THEN THE system SHALL restart it automatically; IF restart fails, THE UI SHALL say so.
14. WHILE calibration is active, THE detectors SHALL emit no scores.

### Testability
15. Every detector SHALL be a pure function with Vitest tests using synthetic landmark/gaze sequences, including a positive and a negative case each.
