# Confidence Gauge: Design

## Modules

- `src/fusion/config.ts`: the single `DEFAULT_CONFIG: FusionConfig`. It holds the per-signal `weights` (strengths between 0 and 1, which do not sum to 1), the `readingWeights` for the four reading sub-signals, `smoothingAlpha` (0.2), `tickMs`, `bands` (yellow 40, red 70), `alert` (threshold 75, minCategories 2, cooldownMs 10000, categoryActive 0.3), the POSSIBLE AI READING and POSSIBLE INCONSISTENCY hold settings, and every detector threshold. `configStore.ts` keeps a runtime copy that the debug sliders mutate.
- `src/fusion/fuse.ts` (pure):
  - `fuse(signals, cfg) -> { raw, reading, contributions }`. Raw confidence is a weighted noisy-OR: `100 x (1 - product of (1 - weight x value))`, so independent signals reinforce each other and one weak signal cannot reach Alert. `contributions` splits `raw` into points per signal and sums back to `raw`.
  - `ema(prev, next, alpha)`, `bandOf(confidence, cfg)`, `activeCategories(signals, cfg)`, and the `CATEGORY_OF` map.
- `src/fusion/alertGate.ts` (pure): `shouldSnapshot({ smoothed, categories, nowMs, lastSnapshotMs }, cfg) -> boolean`. All of these must hold: smoothed strictly above 75, at least two active categories, the visual category among them, and at least 10000 ms since the last snapshot. It is the only place that decides.
- `src/fusion/engine.ts`: `Engine.step({ nowMs, samples, baseline, status })` ticks about every 100 ms. It runs the detectors, fuses, smooths, applies the hold conditions (`stepSustain`) and calls the gate. It also exposes `addTranscript`, `onSpeechStart`, `onSpeechEnd`, `force(type, nowMs)` and `reset()`. It emits no scores while calibrating or without a subject.
- `src/ui/Gauge.tsx`: semicircle needle gauge with band label and `role="meter"`.
- `src/ui/WhyPanel.tsx`: collapsible table of contributions. Speech-only rows read "disabled (speech off)" when speech analysis is off.
- `src/ui/DebugPanel.tsx`: toggled by `D`, sliders bound to the config store. It takes focus when opened and closes on Escape.

## Category map

- visual: fixation, eye contact, darting, blink spike, off-camera dwell
- temporal: line-reading rhythm, sweep regularity
- speech: contradiction, latency

The reading score is a composite of the four reading sub-signals and is not a category member itself. A category is "active" when any member exceeds `cfg.alert.categoryActive` (default 0.3).

## Decisions

- Strict `>` 75 on the smoothed value, not the raw one.
- The gate is pure and unit tested, including the boundary at exactly 75 and at the cooldown edge, and an invariant test checks every alert is above 75 and at least 10 s apart.
- Forced scenarios (keys 1 and 2) raise the signals through the real engine and pass through the same gate, so they cannot create a snapshot below 75.
- After a Pause, Resume calls `Engine.reset()`, which clears smoothing, the hold timers, the claim history and the cooldown.
