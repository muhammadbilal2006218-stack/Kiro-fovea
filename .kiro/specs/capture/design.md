# Capture: Design

## Modules (`src/capture`)

- `sources.ts`: `startWebcam(deviceId?)`, `startScreenShare()`, `listCameras()`. Returns `{stream, kind, hasAudio}`. Maps `NotAllowedError`, `NotFoundError`, `AbortError` to typed `CaptureError` codes used by the UI.
- `frameLoop.ts`: rAF loop. Draws the `<video>` into an `OffscreenCanvas` (fallback: hidden canvas), passes the frame and timestamp to the tracker, measures frame time.
- `fpsGovernor.ts`: pure function `nextTarget(state, frameMs) -> {targetFps, avgMs}` with the 33 ms / 20 ms hysteresis rules. Frame skipping by timestamp delta.
- `faceSelect.ts`: pure `pickFace(faces, lockedId, clickPoint)`: largest bounding-box area by default, nearest-centroid on click, lock expiry after 3 s without match.
- `compat.ts`: feature detection for getUserMedia, getDisplayMedia, SpeechRecognition, WebGL.

## Data

```ts
type CaptureError = 'denied' | 'no-device' | 'ended' | 'unsupported' | 'unknown';
interface CaptureSession { stream: MediaStream; kind: 'webcam'|'screen'; hasAudio: boolean; }
```

## Decisions

- MediaPipe `numFaces: 4` in capture mode, 1 in webcam mode, to support face picking at bounded cost.
- Speech is always the microphone; screen-share audio is not fed to SpeechRecognition (browser limit). UI notes this.
- Governor logic is pure so it can be unit tested.
