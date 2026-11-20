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
