# Interview monitoring: Design

## Where it sits

```
Tracker.update()  ->  TrackOutput { status, sample, faceBoxes, trackedIndex, baseline }
                          |
                          +--> Engine (existing, unchanged) -> confidence gauge, AI READING / INCONSISTENCY alerts
                          |
                          +--> InterviewMonitor (new, src/monitoring/)  -> incidents
                                     |-- outOfFrame.ts   timer, cooldown, warnings
                                     |-- phoneUse.ts     gaze + head pose + object, noisy-OR, persistence, repeats
                                     `-- monitor.ts      gating, history ring, event output
```

The monitor reads the same tracker output as the engine. It does not change the engine, the fusion weights, the 75% gate or any detector threshold. Phone-use evidence does not enter the confidence gauge, because that would change tuned numbers. It produces its own incidents.

All logic is pure: time is passed in, there are no timers inside the modules, and no DOM. `useInterviewMonitoring` is a thin hook that owns the timers, the tab-visibility listener, the beep and the state the UI shows.

## Reuse

Imported unchanged from `src/detectors`: `isOffScreen` (baseline-scaled off-screen limits), `windowOf`, `swings`, `smooth3`, `mean`, `std`, `clamp01`. From `src/evidence/gazeLog`: `sideOf` (the project's left, right, up and down convention). The thresholds for the line-rhythm check (`minSwingDeg`, `spreadK`, `minLineDeg`, `minDriftMs`, `returnMaxMs`, `returnFrac`, `fullCycles`) are the existing `DetectorConfig.reading` values, passed in, so tuning them in the debug panel changes both.

The composite functions `readingSignals`, `dwellScore` and `currentOffScreenMs` are not called directly. They count upward gaze, which must not score here, and the rhythm in `reading.ts` accepts one drift direction only (the open question in `.kiro/steering/gaze-convention.md`). The new code builds on the same primitives and keeps the direction open.

## Out of frame (`outOfFrame.ts`)

`isPresent(faces, trackedIndex, cfg)` -> boolean, from the face box in normalized frame coordinates (the tracker's `boxOf`, which can extend past 0 to 1 when a face is partly out). Visible share = area of the box clipped to the frame / box area.

State machine `stepOutOfFrame(state, { tMs, present, suspended }, cfg)`:

- suspended: reset `absentSince`, end an open absence (`reason: 'suspended'`), no events.
- present: if an absence was open, end it and emit `return` with its duration. Reset `absentSince`.
- absent: `absentSince ??= tMs`. When `tMs - absentSince >= absenceThresholdMs` AND the alert for this absence has not fired AND (`lastAlertMs` is null OR `tMs - lastAlertMs >= cooldownMs`), emit `alert`, set `lastAlertMs`, `warnings += 1`.

One absence gives one alert and one warning. A second absence within the cooldown still waits for the cooldown to end before it can alert, so a candidate who steps in and out is not given a warning each time.

## Phone use (`phoneUse.ts`)

History: `monitor.ts` keeps its own ring of compact samples (t, ah, av, gx, gy, yaw, pitch, blink) at `checkIntervalMs` resolution for `historyMs` (default 60000). It does not depend on the tracker's buffer, which the app empties during bad video.

Per check, over the last `analysisWindowMs` (default 6000):

| Signal | Computation |
|---|---|
| gaze.directed | share of non-blink samples that are off-screen (`isOffScreen`) and on a side other than up (`sideOf`), ramped between `directedMin` and `directedFull` |
| gaze.consistency | `1 - clamp(scatter / regionStdDeg)` of those samples, times directed |
| gaze.repeat | glances (off-screen runs of at least `minGlanceMs`) whose centroid is within `sameSpotDeg` of the most common spot, over `repeatGlanceWindowMs`; `(n - 1) / (fullGlances - 1)` |
| gaze.rhythm | direction-neutral line cycles (slow swing then quick opposite swing), max over the two signs, `cycles / fullCycles` |
| gaze | weighted mean of the four parts (`gazeParts` weights) |
| headPose | the larger of pitch down and head turned away, each from the resting pose learned during calibration, x geometric mean of (head still, iris fixed) |
| object | best "cell phone" confidence in the last `objectHoldMs`, or 0 |

Pitch: positive is down, as for `av` (gaze-convention.md). The sign of head pitch has not been checked on a real face, so `invertPitch` exists in the config.

Combination: `score = 1 - prod(1 - w_i * s_i)`. A moment is a candidate when gaze >= `signalActive` AND at least one of head pose or object >= `signalActive` AND score >= `scoreThreshold`. Gaze alone, head pose alone and object alone cannot qualify.

Timing: a candidate must hold for `phoneUseWindowMs`; gaps up to `gapToleranceMs` do not break it. A finished episode of that length is stored with its end time. When `minRepeats` episodes lie inside `repeatWindowMs`, an incident is raised at the moment the last one reaches the window length, with `start` = the start of that episode, and it is finalised when the episode ends. After an incident the repeat list clears and `cooldownMs` applies.

Thinking profile: during `warmupMs` after calibration, off-screen runs shorter than `thinkingMaxGlanceMs` are counted per side. Later, a short run on a side with at least two learned runs is scored at `thinkingDiscount`. Runs of `phoneUseWindowMs` or longer are never discounted, so a habit of reading a phone cannot be learned as normal.

Notes mode multiplies the phone-use weights by `notesScale` (default 0, which disables the detector).

## Evidence and report

- `SessionStore` gets an `incidents` object store (IndexedDB version 3, created only when missing, so older sessions load), `addIncident`, `updateIncident`, `markReviewed` and wipe. A session meta flag records notes mode and the options chosen.
- `incidentSnapshot.ts` draws the current frame to a canvas no longer than 160 px and encodes a JPEG. The store keeps the newest `snapshotMax`.
- `buildReport` gets an optional `incidents` argument and writes an "incidents for human review" page.

## UI and accessibility

- `OutOfFrameBanner`: `role="status"` text that is rendered only while active, so the banner is announced when it appears and again when it clears. No timer text inside it.
- `MonitoringPanel`: status indicator, counter, incident list, "Reviewed, no concern" buttons, and a timeline strip. The status text lives in one polite region whose text changes only when the status changes.
- Setup gets the consent notice and four options (notes mode, phone-object check, snapshots, candidate ID).
- Colours come only from the token file.

## Camera and model events

The hook watches `visibilitychange` and the `mute` and `unmute` events of the camera track. `App.tsx` forwards the existing capture errors (denied, no device, track ended, model load failure) to `monitor.logCameraIssue`. They produce `camera_issue` incidents and never a warning.

## Object detector (optional)

`@mediapipe/tasks-vision` `ObjectDetector` with a bundled EfficientDet-Lite0 `.tflite` under `public/models/`, loaded from the same origin through the same WASM files the face model uses. It runs about once a second on the existing downscaled frame, only when the option is ticked. It is a weak signal: phones are small, often out of frame, and often missed.

## Out of scope

Demo Mode (no monitoring). Changing `src/detectors`, `src/fusion`, `src/tracking`, `src/cv` or `reading.ts`. Any automatic action on an incident.
