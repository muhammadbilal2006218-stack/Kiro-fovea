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

## Video quality guard

Priority: a false warning costs more than a missed one. Every limit is conservative, metrics are combined, each state has wider exit limits, and a state only changes after sustained evidence.

- `frameQuality.ts` (pure, no DOM, no timers).
  - `measureFrame(pixels, w, h)` measures any RGBA array at its own size and returns `{ brightness, contrast, sharpness, width, height }`. `measureSample(pixels, w, h)` area-averages a larger array down to the 64x36 grid first and measures there. It throws `RangeError` for a size that does not match the array or a capture smaller than the grid.
  - `classifyQuality(m, cfg, from)` returns `ok`, `dark` or `blurry`. `from` is the current state: leaving a state uses its wider exit limits. It refuses metrics from another grid.
  - `QualityTracker.push(sample, t)` debounces (enter: 1.5 s and 3 samples. Exit: 1.0 s and 2 samples. A gap over 1.0 s breaks the streaks) and returns `{ state, from, changed, events }`. Events are `enter` (backdated to the start of the bad run) and `exit` (the last bad sample). `reset(now?)` closes an open period. `applyQualityEvents` folds events into the `{ kind, startMs, endMs }` list kept in the session meta.
  - `qualityDebugRow`, `formatQualityRow` and `trimHistory` build the development-only debug output.
- Limits (all in `QUALITY_CONFIG`, starting values, tune on real cameras):

| Limit | Enter | Exit |
|---|---|---|
| Dark: dim AND low contrast | brightness < 20 and contrast < 25 | brightness < 30 and contrast < 35 |
| Dark: flat at any brightness | contrast < 4 | contrast < 7 |
| Blurry: smooth AND smooth for its contrast | sharpness < 4 and sharpness / contrast^2 < 0.006 | sharpness < 6 and sharpness / contrast^2 < 0.015 |

- Why the grid: the Laplacian variance depends on the resolution it is computed at, and a picture sampled straight at 64x36 carries about 2 units of 8-bit rounding noise even when it is perfectly smooth. `App.tsx` therefore captures 256x144 and `measureSample` averages 4x4 down to 64x36, which brings that floor to about 0.03 and does not depend on how the browser filters a downscale. A different capture size gives the same numbers only when it is the same picture area-averaged. The limits are tuned for the grid, so the grid size is fixed and the classifier checks it.
- `App.tsx` calls `checkQuality(frame, t)` at the top of `process`. It draws `frame` (the loop's own 640 px canvas) onto a cached capture canvas with `willReadFrequently` and high-quality smoothing, measures, classifies from the current state, and pushes into the tracker. On a change it records the events, sets the React state used by the notices, and sets the polite announcement.
- While bad, `process` clears `tracker.samples` after each `tracker.update` (or calls `tracker.reset()` when no baseline exists yet, which restarts the 10 s calibration), skips `observe`, ignores `es.alert`, and still adds a timeline point every second.
- `Pause`, stopping the camera, a new source and the end of the session call `resetQuality()`, which closes an open period at the current time.
- The cover line is `qualityLine()` in `buildReport.ts`. `SessionMeta.quality` in `evidence/types.ts` is the one field this feature adds outside capture, UI and report.
- Fixtures for the tests are in `qualityScenes.ts` (a face, shoulders and background drawn with soft edges and sensor noise, plus blur, dimming and flat frames). Nothing in the app imports it.

### What the synthetic scenes showed (not real cameras)

- Plausible pictures (bright office, laptop camera, slightly dim and dim rooms, clean and soft cameras): sharpness 2.6 to 340, relative sharpness 0.015 or more, brightness 40 or more, contrast 9 or more. All stay `ok`.
- Heavily blurred copies (a box of 4 grid pixels, three passes): sharpness 0.7 to 1.6, relative sharpness 0.003 or less. Flagged. A mild or moderate blur (down to 2 grid pixels) is not flagged.
- Black, flat, and washed-out pictures are `dark`. A frame at brightness 20 and contrast 5 is `ok` on purpose.

### Known limits

- The blur test catches a heavily smeared or very smooth picture, not a moderate defocus. At 64x36 only large-scale blur changes the numbers.
- A very dim picture (brightness 20 to 30, contrast under 7) is not flagged from `ok`, but one that was already `dark` stays `dark` until it is clearly lit. That is the wider exit limit working as intended.
- A very soft, clean, dim picture is the closest plausible case to the blur limit (relative sharpness 0.015 against 0.006). Real cameras may land closer, or further away. The debug output is there to find out.
- A bright flat picture (a white-out) is reported as "too dark", because flat is flat. The hint text names the lens cover and lighting.
- A frozen picture (a minimized shared window that stops updating) is still sharp and is not caught.
- The first second or two of some webcams are dark while the exposure settles. The 1.5 s entry delay absorbs most of it.
- Time in a bad period counts as Normal in the report's band times, because the timeline is kept gap-free at 0%. The cover says so.