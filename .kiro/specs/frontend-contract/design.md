# Frontend contract: what the UI depends on

This is the data the React UI reads. It is written for the CV developer, so you can see what must keep working. All types are re-exported from `src/ui/contract.ts`. They are still defined where they always were, and nothing has moved.

The MediaPipe wiring is still in `src/App.tsx` (`loadLandmarker`, `startFrameLoop`, `Tracker.update`, `Engine.step`). This spec does not change that. Where it should live is for the CV developer to decide.

## Rules every producer must follow

- **One clock.** Every timestamp is `performance.now()` in milliseconds. Alert timing, evidence timestamps, the session origin and the PDF timeline all assume it.
- **Normalized landmarks.** `landmarks` are normalized 0..1 relative to the source frame, in MediaPipe FaceLandmarker layout (478 points, iris points 468-477). The overlay and the evidence photo use the eye indices in `src/tracking/landmarks.ts`.
- **Units.** Angles (`yaw`, `pitch`, `ah`, `av`) are degrees. `gx`, `gy` are -1..1. `openness` is 0..1.3, relative to this subject's open-eye ratio.
- **Sample buffer by reference.** `Tracker.samples` is a ring buffer (about 600 samples). The engine and the gaze trace read it directly each tick, so it must stay a plain array in ascending `t` order.
- **No scores while calibrating.** While `status` is `'calibrating'` or `baseline` is `null`, the engine reports `calibrating: true` and emits no alerts.

## `TrackOutput` (per frame)

Defined in `src/tracking/tracker.ts`. Produced once per processed frame.

| Field | Read by | Used for |
|---|---|---|
| `status` (`'calibrating' \| 'tracking' \| 'no-subject'`) | `App.tsx`, `TelemetryPanel`, engine input | Status text, calibration guard |
| `sample` | `IrisScope`, overlay, evidence photo, `App.tsx` | Pupil size and position, gaze vector |
| `landmarks` | `tracking/overlay.ts`, `evidence/annotate.ts` | Eye contours, iris crosshairs, red iris rings |
| `faceBoxes`, `trackedIndex`, `locked` | `tracking/overlay.ts`, `TelemetryPanel` | Face labels, "SUBJECT LOCKED" |
| `baseline` | engine input, `App.tsx` | Relative thresholds |
| `calibration` (0..1) | `TelemetryPanel` | Calibration percentage |
| `telemetry.blinkRatePerMin`, `gx`, `gy`, `saccades`, `offScreenMs` | `TelemetryPanel` | Live telemetry rows |

## `GazeSample`

Defined in `src/detectors/types.ts`.

| Field | Read by |
|---|---|
| `t` | Engine, `EkgTrace` (x axis) |
| `gx`, `gy` | `IrisScope` (pupil offset), telemetry |
| `ah`, `av` | Engine, `EkgTrace` (the two lines), overlay and evidence gaze vector |
| `blink` | Engine, `EkgTrace` (blink ticks) |
| `openness` | `IrisScope` (pupil radius), detectors |
| `yaw`, `pitch`, `earL`, `earR` | Engine inputs and baseline. Not shown in the UI. |

## `Baseline`

Defined in `src/detectors/types.ts`. Frozen after the 10 s calibration. The UI does not display it. It matters because every detector threshold is relative to it. Fields: `blinkRatePerMin`, `blinkSdPerMin`, `earOpen`, `earThreshold`, `gazeSpreadH`, `gazeSpreadV`, `eyeContactRatio`, `speechCadenceWpm`, `durationMs`.

## `EngineState` (per engine tick, about every 100 ms)

Defined in `src/fusion/engine.ts`.

| Field | Read by |
|---|---|
| `smoothed`, `band` | `Gauge`, `IrisScope` (ring color), timeline sampling in `App.tsx` |
| `calibrating`, `active` | `Gauge`, `App.tsx` (timeline sampling only while active) |
| `contributions`, `raw`, `reading`, `signals`, `categories` | `WhyPanel` |
| `contradiction` | `TranscriptPanel` (side-by-side quotes) |
| `alert` | `App.tsx` (set only on the tick an alert fires) |

## `AlertEvent`

Defined in `src/fusion/engine.ts`. Fields: `id`, `type` (`'AI_DETECTED' | 'FALSE'`), `tMs`, `confidence`, `signals`, `contributions`, `transcript`, `contradiction`, `manual`.

Read by `AlertBanner` (`id`, `type`, `confidence`, `tMs`, `manual`), `Stamp` (`id`, `type`), and `App.tsx`, which turns it into an `EvidenceEvent` for the report.

`confidence` is always above the 75% alert threshold. That gate lives in `src/fusion/alertGate.ts` and is not a UI concern.

## Other status types the UI reads

- `LoopStats` (`fps`, `latencyMs`, `targetFps`): `TelemetryPanel`.
- `Delegate` (`'GPU' | 'CPU'`): `TelemetryPanel`, report degraded-mode list.
- `SpeechStatus`, `Contradiction`: `TranscriptPanel`.
- `Compat`: `CompatNotice`.
- `CaptureSession`, `SourceKind`: `App.tsx`.

## Not part of the contract

Demo Mode (`src/demo`) produces a `TrackOutput` from synthetic data and drives the same UI. It has no video element or stream, so a CV engine never runs in Demo Mode. Anything shown from it is labeled as simulated.

## Additional consumers (calibration screen and dashboard)

| Component | Reads from the CV side | Notes |
|---|---|---|
| `CalibrationPanel` | `TrackOutput.calibration` (0..1) for the progress ring, and whether `TrackOutput.sample` is `null` (no face yet) | The screen moves on when `TrackOutput.baseline` becomes non-null. |
| `BlinkStats` | `telemetry.blinkRatePerMin`, `baseline.blinkRatePerMin`, `sample.openness`, `EngineState.signals.blink`, and the sample buffer (`t`, `blink`) to count blinks in the last 20 s | The count assumes `blink` is true on one frame per blink, as the tracker produces it. |
| `EventTimeline`, `SessionTimer` | Nothing from the CV side | They read the session store (confidence timeline and events) and the session clock. |

## What `App.tsx` does to the CV objects

The CV developer should know these, because they reach into objects that live in `src/tracking` and `src/fusion`:

- **Every source start recalibrates.** After capture and the model are ready, `App.tsx` calls `Tracker.reset()` and `Engine.reset()`, then starts the frame loop. Switching camera or source mid-session therefore re-runs the 10 s baseline.
- **Pause and Resume.**
  - Pause calls the stop function returned by `startFrameLoop`, and stops speech recognition. It keeps the `MediaStream`, the `Tracker` and its baseline.
  - Resume calls `Engine.reset()`, sets `tracker.samples.length = 0` (mutating the public sample array from outside), and restarts the loop with the same options object. The reset prevents stale pre-pause state (a held "sustained" timer, an old smoothed confidence, off-screen samples from before the break) from raising an alert.
  - Anything time-based that is added to the tracker or engine must cope with a gap in `t` after a resume. A proper `resume()` method on those classes would be cleaner than the current outside mutation.
- **Calls made on the tracker:** `reset()`, `update(result, t, aspect)`, `requestLock(point)`, `setSpeechCadence(wpm)`, `getBaseline()`, and a read of `samples`.
- **Calls made on the engine:** `reset()`, `step({ nowMs, samples, baseline, status })`, `addTranscript`, `onSpeechStart`, `onSpeechEnd`, `force(type, nowMs)`.
- **Frame loop ownership.** `App.tsx` starts and stops `startFrameLoop` and holds the `process` callback. If a CV engine takes over the loop, Pause and Resume need an equivalent.
- **Evidence session timing.** The evidence session (origin time, session metadata) is created only after capture and the model are ready. `TrackOutput` timestamps must use the same `performance.now()` clock as that origin.
- **Speech.** Microphone access and `SpeechRecognition` are started only when the user opted in on the setup screen. The CV side never touches them, except that `Tracker.setSpeechCadence` is fed from the recognizer.
