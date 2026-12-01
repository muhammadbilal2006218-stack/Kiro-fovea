# Detection Engine: Requirements

Detectors for "POSSIBLE AI READING" (reading) and "POSSIBLE INCONSISTENCY" (stress/inconsistency), plus speech claim analysis.

## Acceptance criteria (EARS)

### Reading ("POSSIBLE AI READING")
1. THE reading detector SHALL output four signals, each normalized 0 to 1: line-reading saccade rhythm, off-camera fixation, eye-contact reduction, and saccade-interval regularity.
2. WHEN horizontal gaze velocity shows repeated drifts in one direction (which direction is under review, see .kiro/steering/gaze-convention.md) each ended by a fast return sweep within a sliding 6 to 10 s window, THE rhythm signal SHALL rise toward 1.
3. WHEN gaze stays outside the on-screen region for more than 2.5 s toward a consistent region, THE fixation signal SHALL rise toward 1.
4. WHEN the eye-contact ratio falls below the baseline ratio, THE eye-contact signal SHALL scale with the relative drop.
5. WHEN saccade-interval variance is low relative to the baseline, THE regularity signal SHALL rise toward 1.
6. THE system SHALL fire POSSIBLE AI READING only after the weighted reading score has stayed above its threshold for at least 4 continuous seconds.

### Stress ("POSSIBLE INCONSISTENCY")
7. WHEN high-velocity saccades occur without reading rhythm, THE darting signal SHALL rise toward 1.
8. WHEN the blink-rate z-score against baseline exceeds 2, THE blink signal SHALL be above 0 and reach 1 at z >= 4.
9. WHEN a new factual claim (number, year, or "I have/never/always" statement) conflicts with an earlier claim on the same entity or number, THE system SHALL raise a contradiction flag with both quoted lines.
10. WHEN the pause before answering exceeds the baseline cadence by the configured margin, THE latency signal SHALL be raised as a minor signal.
11. THE system SHALL fire POSSIBLE INCONSISTENCY only when a contradiction or stress cluster coincides with at least one visual signal.

### Degraded modes
12. IF speech analysis is off, THEN THE engine SHALL run on visual signals only, THE contradiction and latency signals SHALL be shown as disabled, and THE UI SHALL show the neutral status "SPEECH: OFF (VISUAL SIGNALS ONLY)". IF speech analysis is on but no transcript is available, THEN THE engine SHALL run on visual signals only and THE UI SHALL show the fault status "NO TRANSCRIPT: VISUAL SIGNALS ONLY" with the reason.
13. IF speech recognition ends, THEN THE system SHALL restart it automatically; IF restart fails, THE UI SHALL say so.
14. WHILE calibration is active, THE detectors SHALL emit no scores.

### Testability
15. Every detector SHALL be a pure function with Vitest tests using synthetic landmark/gaze sequences, including a positive and a negative case each.

### Speech is opt-in
16. THE UI SHALL show the privacy sentences for speech and for local storage (Landing, Setup, in-app note) from the shared `src/evidence/labels.ts` constants, and a line next to the checkbox saying recognition uses the browser language. THE system SHALL NOT create a speech recognizer or request the microphone unless the user ticked the speech-analysis checkbox on the Setup screen. The choice SHALL be held in memory for the session only, SHALL default to off, and SHALL be reset by a wipe. Demo Mode SHALL never use the microphone.
17. WHEN a session is paused, THE system SHALL stop speech recognition. WHEN it resumes and speech analysis is on, THE system SHALL start it again.
