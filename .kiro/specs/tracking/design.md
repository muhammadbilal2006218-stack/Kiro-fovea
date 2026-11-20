# Tracking: Design

## Modules (`src/tracking`)

- `modelLoader.ts`: lazy `import('@mediapipe/tasks-vision')`, creates FaceLandmarker (`runningMode: 'VIDEO'`, GPU then CPU). The only file allowed to fetch.
- `landmarks.ts`: index constants. Iris: right 468-472, left 473-477. Eye corners and lids from the standard FaceMesh indices.
- `features.ts` (pure):
  - `eyeAspectRatio(lm, eye)`: (|p2-p6| + |p3-p5|) / (2|p1-p4|)
  - `irisPosition(lm, eye)`: iris center projected on corner-to-corner axis, normalized to [-1, 1]; vertical from lid distances
  - `headPose(matrix)`: yaw and pitch from the 4x4 transformation matrix
  - `combinedGaze(iris, pose)`: iris angle plus head-pose angle, degrees
- `blink.ts` (pure state machine): EAR threshold = baseline mean - k * baseline sd, 2-8 frame closure.
- `baseline.ts`: accumulates 10 s of samples, outputs `Baseline {blinkRate, blinkSd, gazeSpreadX, gazeSpreadY, speechCadence}`. Speech cadence is fed from `src/speech`; if absent, marked unavailable.
- `saccades.ts` (pure): velocity-threshold saccade segmentation over a ring buffer.
- `overlay.ts`: draws crosshairs, contours and gaze vector on the display canvas.

## Data

```ts
interface GazeSample { t: number; gx: number; gy: number; yaw: number; pitch: number;
  earL: number; earR: number; blink: boolean; openness: number; faceId: number; }
```

## Decisions

- Samples go in a fixed-size ring buffer (about 15 s at 30 FPS) so memory is bounded.
- Time is always passed in (`performance.now()` at the call site) so tests use synthetic clocks.
- Thresholds derive from `Baseline`, never from constants, except the config multipliers.
