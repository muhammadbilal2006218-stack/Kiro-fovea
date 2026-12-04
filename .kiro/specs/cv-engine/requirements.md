# CV Engine: Requirements (revision 2)

Scope: a thin facade at `src/cv/index.ts` over the existing `src/capture`, `src/tracking`, `src/detectors` and `src/fusion` code. It exposes a stable, neutral contract to the frontend. It does not reimplement tracking, detection or fusion. Frontend/UI is owned by another developer.

## Glossary
- **Facade**: `src/cv/`.
- **Observation**: `FrameObservation`, one per processed frame.
- **Event**: `CvEvent`, delivered as `CvEventUpdate` through `onEvent`.
- **Gated event**: an event that comes from an alert the fusion engine raised after `src/fusion/alertGate.ts` allowed it.
- **Existing pipeline**: `loadLandmarker` + `Tracker` + `Engine` + `startFrameLoop`.

## R1. Reuse
1. The Facade SHALL compose the existing pipeline and adapt `TrackOutput`, `GazeSample`, `LoopStats`, `Delegate`, `EngineState` and `AlertEvent` to the contract.
2. The Facade SHALL NOT modify existing modules, and SHALL NOT duplicate tracking, blink, saccade, baseline, detector or fusion logic.
3. Labels derived from existing values (gaze direction) SHALL reuse the existing off-screen limits from `detectors/dwell.ts`.

## R2. Clock
1. `performance.now()` is the only clock. The frame loop already passes it as `t`.
2. The Facade SHALL expose the raw value as `clockMs` and a session-relative `timestampMs = clockMs - originMs`. `originMs` is the time of `start()` or a value passed in by the frontend, so both sides share one origin.
3. `timestampMs` includes paused time.

## R3. Alert gate
1. `src/fusion/alertGate.ts` SHALL remain the only place that decides whether an alert fires.
2. The Facade SHALL NOT compare confidence or any signal to an alert threshold, and SHALL NOT read `cfg.alert`. Gated events come only from the `AlertEvent`s that `Engine.step` returns.
3. Events that do not come from the gate (`face_not_detected`, `multiple_faces`) SHALL come from the tracker's own status and face count, with the presentation debounce documented in `adapt/events.ts`.

## R4. Events
1. v1 event types: `possible_off_screen_reading`, `unusual_movement_pattern` (both gated), `face_not_detected`, `multiple_faces`.
2. The Facade SHALL NOT expose the fusion engine's internal alert names. The mapping lives in `src/cv/adapt/alertMap.ts` only.
3. Every event SHALL carry: stable id, type, `gated`, `forced`, start and end, measurements, pattern confidence (0..1), explanation, and a limitations text. "Possible" SHALL appear in the name or text of every gated event.
4. Measurements (numbers) and interpretation (text) SHALL stay in separate fields.
5. `onEvent` SHALL be the only event mechanism. Observations carry only `activeEventIds`. Events SHALL start once, end once and update at most once per second.
6. Confidence SHALL describe the observed pattern only. The Facade SHALL NOT output any field or text claiming lying, dishonesty, intent or cheating.
7. `force()` SHALL be documented as debug/demo only, and events it causes SHALL carry `forced: true`.

## R5. Lifecycle and errors
1. `createEngine()` SHALL be cheap and SHALL NOT access the camera or load the model.
2. `start(video, config)` SHALL load the model, create the tracker and engine, and start the frame loop. Errors before it resolves SHALL reject it. Later errors SHALL go to `onError`. No error is delivered through both.
3. `stop()` SHALL be idempotent, end ongoing events, stop the frame loop and close the landmarker. It SHALL NOT stop the frontend's stream tracks.
4. `pause()` and `resume()` SHALL reproduce what `App.tsx` does by hand today (stop and restart the loop, reset the engine and clear the sample buffer on resume) without editing `Tracker` or `Engine`.
5. Subscriptions SHALL survive `stop()` and `start()`, SHALL be asynchronous, and a throwing subscriber SHALL NOT affect others or the pipeline.
6. Device loss (stream ended) SHALL pause the session, end ongoing events, report `device_lost` once, and SHALL NOT create a `face_not_detected` event.
7. Speech pass-through: `addTranscript`, `onSpeechStart`, `onSpeechEnd`, `setSpeechCadence`. Speech capture stays outside the CV engine.

## R6. Observations and summary
1. Unavailable values SHALL be `null`, never `NaN`. Without a face: direction `unknown`, gaze x/y `null`, no blink.
2. Gaze direction SHALL be `unknown` while the baseline is not complete.
3. `simulated` SHALL be true for every observation and summary from the mock engine.
4. `getSummary()` SHALL be valid in any state. Statistics SHALL be `null` when data is insufficient (gaze distribution below 5 s of usable gaze, blink rate below 15 s of visible time), with `dataSufficiency` as `none`, `partial` or `sufficient`. No single score or rating of a person SHALL be produced.
5. Pauses SHALL NOT count as active time.

## R7. Non-functional
1. All processing is local. `npm run check:network` SHALL stay green.
2. The Facade SHALL report measured `processingFps`, `targetFps` and the delegate. No fixed FPS is promised before M3 measurements on the demo laptop.
3. Target browsers: Chrome and Edge desktop on Windows.
4. Claims test: product claims in `src/cv/` (string and template literals, identifiers, emitted event text) SHALL contain no verdict language. Comments, `.kiro/` and `docs/` are not scanned.
5. Adapters SHALL be unit-testable without a camera or MediaPipe.
6. Documentation of limitations and measured results in `docs/cv-validation.md`.

## R8. Mock engine
1. `createMockEngine()` SHALL implement the same interface and lifecycle as the real engine, by playing the existing `src/demo` scenario through the real fusion `Engine` and the same adapters.

## Out of scope
React UI, dashboard, capture UI, charts, reports, speech recognition, any backend service. Any classification of lying, deception or cheating is permanently out of scope.
