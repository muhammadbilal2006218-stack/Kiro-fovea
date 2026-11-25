# Capture: Design

## Modules (`src/capture`)

- `sources.ts`:
  - `startWebcam(deviceId?)` (always `audio: false`, because `SpeechRecognition` opens its own microphone capture), `startScreenShare(withAudio = false)`, `listCameras()`, `stopStream()`, `watchStreamEnd()`. Capture functions return `{ stream, kind, hasAudio, deviceId? }`. `mapError` turns `NotAllowedError`, `NotFoundError`, `AbortError` and others into typed `CaptureError` codes with in-theme messages.
  - `watchPermission(name, cb)` reports and follows camera or microphone permission (`granted | denied | prompt | unknown`).
  - `requestCameraAccess()` asks for the camera once, releases it, and returns the camera list (used by "Check camera" on Setup).
  - `startScreenShare(withAudio = false)` asks for `getDisplayMedia({ video: true, audio: withAudio })`. `App.tsx` passes the speech-analysis choice, so shared audio is requested only when speech is on. Even then the audio is only checked for presence (to show the "NO TAB AUDIO" note). It is not analyzed or recorded.
- `frameLoop.ts`: `requestAnimationFrame` loop. Draws the `<video>` into a detached `<canvas>` (downscaled to at most 640 px on the long side), passes the frame and a timestamp to the `process` callback, and measures frame time. `startFrameLoop(options)` returns a stop function. The options object can be reused to restart the loop, which is how Resume works.
- `fpsGovernor.ts`: pure `nextGov(state, frameMs) -> state` with the 33 ms / 20 ms hysteresis rules (degrade after 30 frames averaging over 33 ms, recover after 90 consecutive frames under 20 ms).
- `faceSelect.ts`: pure `pickFace(boxes, lock, nowMs, click?)`: largest bounding-box area by default, the face under or nearest a click on click, lock expiry after 3 s without a match.
- `compat.ts`: feature detection for getUserMedia, getDisplayMedia, SpeechRecognition, WebGL, and a Chromium check. `problems` and `ok` cover only the video features. A missing `SpeechRecognition` is reported separately as `speechProblem`, and the UI shows it only after the speech checkbox is ticked (next to the checkbox on Setup, and in the dashboard compatibility notice), so people who never asked for speech analysis are not told about it.

## Data

```ts
type CaptureErrorCode = 'denied' | 'no-device' | 'cancelled' | 'ended' | 'unsupported' | 'unknown';
interface CaptureSession { stream: MediaStream; kind: 'webcam' | 'screen'; hasAudio: boolean; deviceId?: string }
```

## Decisions

- MediaPipe `numFaces: 4` in capture mode, 1 in webcam mode, to support face picking at bounded cost.
- Speech is always the microphone, and only when the user opted in. Screen-share audio is never fed to SpeechRecognition (browser limit). The UI says so.
- Governor logic is pure so it can be unit tested.
- There is no `OffscreenCanvas` and no worker. Frame grabs use a detached canvas and all analysis runs on the main thread.
- `src/App.tsx` owns the frame loop and the capture session. There is no `src/cv/` facade.
