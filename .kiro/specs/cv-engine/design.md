# CV Engine: Design (revision 2)

Status: DRAFT, contract not frozen. Implements `requirements.md`. The contract types are in `src/cv/types/index.ts`, which is the single source of truth. This document explains the design around it and lists what the frontend developer needs to review.

## 1. Overview

`src/cv/` is a facade over the existing pipeline.

```
<video> (frontend)          src/cv (this work)                                existing code
      |
 startFrameLoop ----------> process(frame, t)                                capture/frameLoop.ts
                              |  detectForVideo                              tracking/modelLoader.ts
                              |  Tracker.update -> TrackOutput               tracking/tracker.ts
                              |  Engine.step    -> EngineState, AlertEvent   fusion/engine.ts, alertGate.ts
                              v
                           CvPipeline.push({ track, engine, alerts, clockMs, loop, delegate })
                              |-- EventAdapter    -> CvEventUpdate[]   (adapt/events.ts, adapt/alertMap.ts)
                              |-- toObservation   -> FrameObservation  (adapt/observation.ts)
                              |-- SummaryAggregator                    (adapt/summary.ts)
                              v
                     onObservation / onEvent / getSummary
```

Milestone 1 (done): contract types, `CvPipeline` and its adapters, and `createMockEngine()`. Milestone 2 (done): `createEngine()` (`src/cv/engine.ts`, production wiring in `src/cv/defaults.ts`) feeds the real pipeline into the same `CvPipeline`. Mock and real engine share one adapter path. Every external dependency (clock, `loadLandmarker`, `startFrameLoop`, `Tracker`, `Engine`, `watchStreamEnd`) is injected through `EngineDeps`, so tests need no camera or model.

## 2. Mapping from existing types

| Contract field | Source |
|---|---|
| `status`, `calibration` | `TrackOutput.status`, `.calibration`, `.baseline !== null` |
| `faceDetected` | `TrackOutput.sample !== null` |
| `faceCount` | `TrackOutput.faceBoxes.length` |
| `gaze.x`, `gaze.y` | `x = -GazeSample.ah`, `y = GazeSample.av` (degrees). x > 0 is the subject's own right (image-left in an unmirrored camera). y > 0 is down. The tracker's `ah` stays in camera-image convention (ah > 0 = image-right) |
| `gaze.direction` | derived with `isOffScreen` and the subject's baseline, in the subject's view (`ah > 0` gives `left`). `unknown` without baseline or sample |
| `gaze.openness` | `GazeSample.openness` |
| `blink.detected` | `GazeSample.blink` |
| `blink.ratePerMinute` | `telemetry.blinkRatePerMin`, null while calibrating |
| `headPose` | `GazeSample.yaw`, `.pitch` |
| `processingFps`, `targetFps` | `LoopStats.fps`, `.targetFps` |
| `delegate` | `Delegate` from `loadLandmarker` |
| gated events | `AlertEvent` returned by `Engine.step`, ended by `EngineState.aiActive` / `falseActive` |
| `face_not_detected` | `TrackOutput.status === 'no-subject'` |
| `multiple_faces` | `faceBoxes.length > 1`, debounced |

## 3. Events

- **Delivery.** `onEvent` delivers `{ phase: 'started' | 'updated' | 'ended', event }`. The frontend keeps a map by `event.id` and replaces the entry on every update. `FrameObservation.activeEventIds` only lists ongoing ids, for syncing a live indicator. Duplicates are impossible by design because there is one data path.
- **Gated events** (`possible_off_screen_reading`, `unusual_movement_pattern`). One event starts per fusion alert. A repeated alert of the same type while one is ongoing refreshes it. The event ends when the engine's sustained flag for that type drops. Measurements are the signal values and per-signal points from the alert. `confidence` is the engine's smoothed value divided by 100, the confidence in the pattern. The adapter never compares it with a threshold.
- **Face events.** `face_not_detected` follows the tracker's `no-subject` status, which already waits 2 s. `multiple_faces` needs more than one face for 1 s to start and one face or fewer for 0.5 s to end. These two timings are presentation debounce in `EVENT_TIMING`, not detection thresholds. Their confidence is 1 because they are direct measurements.
- **`forced`.** True when the fusion engine marks the alert as manual (the `force()` shortcut). The UI must label such events as demo/debug.
- **Texts.** Explanation and limitations are fixed per type in `adapt/text.ts`, and each states that the result is an observation for a human reviewer. The claims test scans them.
- **Names.** The fusion engine's internal alert names appear only in `adapt/alertMap.ts`. Everything exposed is neutral.

## 4. Lifecycle (implemented in M2)

States: `idle`, `starting`, `running`, `paused`, `stopped`.

| Call | Behavior |
|---|---|
| `createEngine()` | Cheap, synchronous. No camera, no model. |
| subscribe | Any state. Survives `stop()` and `start()`. |
| `start(video, config?)` | From `idle`/`stopped`: new session (new `Tracker`, `Engine`, `CvPipeline`, so the 10 s baseline runs again, as `App.tsx` does today). From `paused`: same as `resume()`. In `starting`/`running`: rejects `invalid_state`. Waits up to `videoReadyTimeoutMs` for frames, else rejects `source_not_ready`. Pass `frameMirrored` explicitly for mirrored source pixels (default false). Model failure rejects `model_load_failed`. |
| Source switch | To change camera, source or `numFaces`, call `stop()` then `start(newVideo, { numFaces })`. That is a new session: the model reloads and the 10 s baseline runs again, matching `App.tsx`, which recalibrates on every source start. `start(newVideo)` while paused instead resumes the same session (used after device loss). |
| `numFaces` | Default 2. The frontend should pass it explicitly, as `App.tsx` does today: 1 for webcam, 4 for screen share. With 1, `multiple_faces` can never fire. The facade does not pick a value from the source kind. |
| `stop()` | Idempotent. Ends ongoing events, stops the loop, closes the landmarker. Does not stop the frontend's stream. `stop()` during `starting` rejects the pending `start()` with `start_aborted`. |
| `pause()` / `resume()` | Pause stops the loop and ends ongoing events. Resume resets the fusion engine, clears the sample buffer, and restarts the loop. The baseline is kept. |
| `getSummary()` | Any state. After `stop()` it keeps the last session until the next `start()`. |
| Errors | Before `start()` resolves: rejection. After: `onError`. Never both. |

React usage (StrictMode safe): create the engine once, subscribe in an effect, call `start(videoEl)`, and in the cleanup unsubscribe and call `stop()`. A `start_aborted` rejection from a StrictMode double effect can be ignored.

## 5. Edge cases

| Situation | Behavior |
|---|---|
| No face | Observation continues. `faceDetected` false, gaze `unknown` with null x/y/openness, no blink, `headPose.available` false. After the tracker's 2 s limit, `face_not_detected` starts. |
| Face visible but not the locked one | `faceCount` > 0 with `faceDetected` false. |
| Calibrating | Direction `unknown`, blink rate null, `calibration.progress` 0..1. No gated events (the fusion engine reports none). |
| Capture failure (the frontend's `startWebcam`/`startScreenShare`) | Not an engine error. `mapCaptureError(e)` maps the existing `CaptureError` codes to `permission_denied`, `no_camera`, `device_lost` or `unsupported_browser`, so the UI can show both kinds of failure the same way. |
| Stream ends unexpectedly | Session pauses, ongoing events end, `onError(device_lost)` once. No observations while paused, no `face_not_detected`. The frontend calls `start(newVideo)` to resume, or `stop()`. |
| Video not ready | `start()` rejects `source_not_ready` after `videoReadyTimeoutMs`. If drawable frames stop after start, `onFrameUnavailable` steps a `no-subject` observation so confidence and UI state do not remain stale. |
| Frame exception | The frame loop already catches and logs it. After repeated failures the engine pauses and reports `processing_failed`. |
| No usable data in the session | Summary returns null statistics, `dataSufficiency: 'none'`. The frontend shows "not enough data". |
| Low FPS | `processingFps` and `targetFps` show it. The frame-loop governor owns degradation from 30 to 15. |

## 6. Summary rules

- `durationMs` is active time between observations. A gap above 1 s or a `pause()` is not counted.
- `gazeDistribution` covers only known directions and is null below 5 s of usable gaze. `unknownGazeRatio` reports the rest.
- `blink.meanRatePerMinute` uses face-visible time and is null below 15 s.
- `dataSufficiency`: `none` below 5 s of visible face, `partial` below 30 s, `sufficient` otherwise.
- No score, grade or rating of a person is produced.

## 7. Contract changes from the earlier draft

| Earlier draft | Now | Reason |
|---|---|---|
| `maxProcessingFps` | removed. `processingFps`, `targetFps` reported | `fpsGovernor` owns throttling |
| `CalibrationSession` | removed. `calibration { progress, complete }` | calibration is the automatic 10 s baseline |
| `gaze.confidence`, `gaze.calibrated` | removed. `gaze.openness`, `calibration.complete` | no per-frame gaze confidence exists |
| `headPose.roll`, `trackingQuality` | removed | not produced by existing code |
| `blink.eyesClosed`, `closureDurationMs`, `totalCount`, `windowSeconds` | removed. Totals in the summary | not produced per frame |
| `timestampMs` excluded pauses | `timestampMs = clockMs - originMs` | matches `App.tsx` and the evidence/PDF timelines |
| `FrameObservation.events` | `activeEventIds` | one event path |
| `onEvent(CvEvent)` | `onEvent(CvEventUpdate)` | start/update/end phases |
| six event types | four neutral types | decision: gated alerts plus face-lost and multiple-faces |
| `CvEvent` | adds `gated`, `forced`; measurements are numbers only | explainability and demo labeling |
| `EngineState` (lifecycle) | `LifecycleState` | avoids a clash with the fusion `EngineState` |
| `start(source: video or stream)` | `start(video)` | the frontend owns the stream |
| error codes `permission_denied`, `no_camera` | removed | capture stays in `capture/sources.ts` |
| new | `simulated`, `clockMs`, `delegate`, `pause()`, `resume()`, speech pass-through, `force()` | integration needs |
| new (M2) | `CvErrorCode`: `permission_denied`, `no_camera` | capture failures mapped by `mapCaptureError()` |
| new (M2) | `createEngine(): CvUiEngine`, `mapCaptureError()` | real engine and capture error mapping |
| new (M2), UI-only | `onFrame(cb)` with `UiFrame { track, engine, alert }` | raw data for overlay, iris scope, EKG and evidence photos. Not on `FoveaEngine`, not versioned with the contract |

## 8. For the frontend developer

Review `src/cv/types/index.ts` and sections 3 to 7 here. Questions:
1. Decided: the facade owns the frame loop and model. `App.tsx` passes its `HTMLVideoElement` to `start(video)`. The facade never stops the caller's `MediaStream` tracks.
2. Decided: UI-only `onFrame` delivers `{ track: TrackOutput, engine: EngineState, alert: AlertEvent | null }` per frame (`src/cv/uiOnly.ts`). It is raw internal data with the fusion engine's own names. It must not be shown as a finding. Findings and their text come from `onEvent`. Subscribers run in a microtask, slightly after the frame.
3. Decided: the facade supplies `limitations` on every event, and the frontend displays it.
4. Can the internal alert names (`AI_DETECTED`, `FALSE`) and the UI labels built on them be renamed? They conflict with the project's own rule against verdict labels. The facade hides them. The rename is your decision.
5. Proposed addition to `.kiro/steering/structure.md` (not made by me): `src/cv/ facade over capture, tracking, fusion; the only thing ui imports for CV data`, and the rule `ui -> cv -> fusion/tracking/capture -> detectors`.

## 9. Testing

- Adapters: unit tests with synthetic `TrackOutput` and `EngineState` (`src/cv/adapt/*.test.ts`).
- Mock engine: full scenario with a fake clock, lifecycle, subscriptions, pause handling, speech pass-through (`mock.test.ts`).
- Claims test (`claims.test.ts`): parses `src/cv` sources with the TypeScript compiler and checks string literals, template literals and identifiers for verdict language, and checks every emitted event string. Comments are ignored. The fusion engine's internal alert names are permitted in `adapt/alertMap.ts` only.
- M2: `engine.test.ts` (38 tests) with injected fakes for the clock, `loadLandmarker`, `startFrameLoop`, `Tracker`, `Engine` and a `MediaStream` whose tracks count `stop()` calls. `debug/debug.test.ts` (7 tests): statistics, and the probes pass frame-loop options through unchanged.
- M3: standalone harness on the real camera for FPS, latency, lifecycle and accuracy checks (section 12).

## 10. Hook H.1 (created)

`.kiro/hooks/cv-claims-check.json`, in the IDE hook format (created from the approved spec):

```json
{
  "version": "v1",
  "hooks": [
    {
      "name": "CV claims check on save",
      "trigger": "PostFileSave",
      "matcher": "src/cv/.*[^/]*\\.ts$",
      "action": { "type": "command", "command": "npx vitest --run src/cv/claims.test.ts" },
      "enabled": true
    }
  ]
}
```

It is read-only and only triggers on `.ts` files under `src/cv/`. The legacy `cv-claims-check.kiro.hook` was deleted so the check runs once per save. The existing hooks (`detector-tests`, `no-network-guard`, `ui-style-check`) are unchanged.

## 11. Risks

1. Gaze direction labels depend on the baseline and on camera placement. Left and right are as seen in the camera image, to be verified on the real camera in M3.
2. The existing blink and gaze logic has its own limits (frame rate, glasses, lighting). M3 measures them. Fixes are proposed to the owner, not patched here.
3. The facade depends on `App.tsx` conventions (reset on source start, reset on resume). If those change, the facade follows.
4. Misuse of events as verdicts. Mitigation: neutral names, fixed limitations text, the claims test, and the request to display limitations.

## 12. Debug harness (M3 tool)

Standalone page under `src/cv/debug/`, never part of the app. Run from the repo root with `npx vite --config src/cv/debug/vite.config.ts`, then open http://localhost:5174 in Chrome or Edge. Its own Vite config serves the existing `public/models` and skips the app's PostCSS/Tailwind. The app's `vite.config.ts` and `index.html` are untouched.

| File | Role |
|---|---|
| `index.html`, `harness.ts` | Page. Production facade (`createEngineWith(withProbes(defaultDeps()))`), the app's `startWebcam` (same constraints, video only), `drawOverlay` for landmarks. Colors from `theme/tokens` (debug-only allowed import). |
| `probe.ts` | Wraps `loadLandmarker` to time each `detectForVideo` call, and `startFrameLoop` to copy `LoopStats`. Options, including the analysis resolution, pass through unchanged. |
| `measure.ts` | Pure statistics and the markdown table. |
| `vite.config.ts` | Harness dev server, port 5174. |

Readouts: delegate, numFaces of the loaded model, processing FPS, governor target (30 or 15), loop latency (the frame loop's mean over 30 frames: draw, detect, tracker, fusion, adapters; subscribers excluded), `detectForVideo` mean/p95 over the last 60 frames, start time including model load, camera resolution, state, status and calibration, faces in frame, gaze direction, blink rate, and neutral events with limitations text.

"Measure 30 s" records one window: processed FPS, loop latency, detect mean/p50/p95, share of time at 15 FPS, start time, whether the window was fully after calibration, and the maximum number of faces seen. "Copy results" produces a markdown table for `docs/cv-validation.md`. Changing numFaces stops and restarts the engine (model reload, recalibration).

Not changed by the harness: camera constraints (1280x720 ideal, from `startWebcam`), analysis frame size (640 px longest side, frame-loop default), any threshold or config value. The harness owns its camera stream and stops it on page hide. The facade does not.

Limits: the delegate is whatever `loadLandmarker` picks (GPU unless it fails to start). Forcing CPU needs the change in `proposal-delegate-override.md`.
