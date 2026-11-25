# Tracking: Design

## Modules (`src/tracking`)

- `modelLoader.ts`: lazy `import('@mediapipe/tasks-vision')`, creates FaceLandmarker (`runningMode: 'VIDEO'`, GPU then CPU). The only file allowed to fetch.
- `landmarks.ts`: index constants. Iris: right 468-472, left 473-477. Eye corners and lids from the standard FaceMesh indices.
- `features.ts` (pure):
  - `eyeAspectRatio(lm, eye, aspect = 1)`: (|p2-p6| + |p3-p5|) / (2|p1-p4|), with distances corrected for the video aspect ratio
  - `irisPosition(lm, eye, aspect = 1)`: iris center projected on corner-to-corner axis, normalized to [-1, 1]; vertical from lid distances
  - `headPose(matrix)`: yaw and pitch from the 4x4 transformation matrix
  - `combinedGaze(iris, pose)`: iris angle plus head-pose angle, degrees
- `blink.ts` (pure state machine): a blink is reported on the frame the eye reopens, if it was closed (EAR below the threshold) for 2 to 8 frames. The threshold is 75% of the subject's own median open-eye EAR (`earClosedRatio` in `tracking/config.ts`). While calibrating it uses a running median, afterwards the frozen `baseline.earThreshold`.
- `baseline.ts`: accumulates 10 s of samples and outputs a frozen `Baseline` (`blinkRatePerMin`, `blinkSdPerMin`, `earOpen`, `earThreshold`, `gazeSpreadH`, `gazeSpreadV`, `eyeContactRatio`, `speechCadenceWpm`, `durationMs`). Speech cadence is fed from `src/speech`; it is `null` when speech analysis is off or no speech was heard. The 10 s start when a face is first seen, not when capture starts.
- `tracker.ts`: turns each `FaceLandmarkerResult` into a `TrackOutput` (see the frontend-contract spec). It picks the tracked face (`capture/faceSelect`), runs the blink and saccade state machines, owns the baseline, and keeps the recent sample ring buffer. It exposes `requestLock`, `releaseLock`, `setSpeechCadence`, `getBaseline` and `reset`.
- `saccades.ts` (pure): velocity-threshold saccade segmentation over a ring buffer.
- `overlay.ts`: draws crosshairs, contours and gaze vector on the display canvas.

## Data

```ts
// src/detectors/types.ts
interface GazeSample {
  t: number;            // ms, performance.now() clock
  gx: number; gy: number;       // iris position, -1..1
  yaw: number; pitch: number;   // head pose, degrees
  ah: number; av: number;       // combined gaze angle (iris + head), degrees
  earL: number; earR: number;
  blink: boolean;
  openness: number;     // 0..1.3, relative to this subject's open-eye EAR
}
```

There is no per-sample face ID. The tracked face is chosen in the tracker, and `TrackOutput` reports `trackedIndex` and `locked`.

## Decisions

- Samples go in a fixed-size ring buffer (600 samples, about 20 s at 30 FPS) so memory is bounded.
- The tuning constants (`irisDegX`, `irisHalfRangeX`, `earClosedRatio`, `saccadeVelocity` in `tracking/config.ts`) were chosen without real-face data and are untested on hardware.
- Time is always passed in (`performance.now()` at the call site) so tests use synthetic clocks.
- Thresholds derive from `Baseline`, never from constants, except the config multipliers.
