# Detection Engine: Design

## Modules

`src/detectors` (pure, no DOM, no clocks):
- `reading.ts`: `readingSignals(samples, baseline, cfg) -> {rhythm, fixation, eyeContact, regularity}`; `readingScore(signals, cfg.weights)`.
  - Rhythm: horizontal velocity sign-change analysis. Count slow positive drifts closed by a negative sweep exceeding `sweepVelocity`; score = min(1, cycles / cfg.minCycles), weighted by drift consistency.
  - Fixation: longest run outside the screen region >= 2.5 s, plus region consistency (low spread of gaze centroid).
  - Eye contact: fraction of time within the on-screen cone vs `baseline`.
  - Regularity: 1 - clamp(CV of inter-saccade intervals / cfg.cvRef).
- `darting.ts`: fraction of high-velocity saccades (> k * baseline spread) not explained by rhythm.
- `blinkSpike.ts`: z-score vs baseline, mapped to 0..1 over z in [2, 4].
- `dwell.ts`: off-screen dwell time.
- `latency.ts`: pause between question end and speech onset vs baseline cadence.
- `claims.ts`: `extractClaims(text) -> Claim[]` (numbers, years, first-person absolutes) and `findContradictions(claims, newClaim)`; entity = nearest noun phrase or number token.
- `sustain.ts`: `Sustained(thresholdMs)` helper for the 4 s rule, passed time explicitly.

`src/speech`: `recognizer.ts` wraps SpeechRecognition (continuous, interimResults, auto-restart with backoff), emits final text and speech-start/stop timestamps. Mic only; in screen mode the UI recommends speakers/loopback.

## Signal categories (used by fusion)

- visual: darting, blink spike, eye contact
- temporal: reading rhythm, regularity, fixation, dwell
- speech: contradiction, latency

## Decisions

- POSSIBLE AI READING gate: `readingScore >= cfg.reading.threshold` for 4 s.
- POSSIBLE INCONSISTENCY gate: (contradiction OR stress cluster) AND at least one visual signal > cfg.visualMin.
- Stress cluster = at least 2 of {darting, blink spike, latency} above cfg.clusterMin.
