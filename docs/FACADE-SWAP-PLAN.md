# Plan: switching App.tsx to the CV facade

Status: plan only. Nothing in this document has been applied. `src/App.tsx` belongs to the frontend developer, and the swap needs their work or explicit approval.

Baseline: `feat/cv` at `2d55fda`, which includes `origin/main` at `37a75f0`. `src/App.tsx` is 1457 lines. Line numbers below are approximate (about ±5). They were read from that version and will move once the frontend developer changes the file. Search for the named symbol instead of trusting the number.

## 1. Recommendation

Do not swap `App.tsx` onto the facade before the demo.

- The swap gives the audience nothing new. It moves the same pipeline behind a new interface.
- Main's frame-quality guard (section 3, gap 5) is not in the facade. Switching now would drop it, so the swap would remove a safeguard shortly before a demo.
- `src/cv` has no tests that run `App.tsx`, and `App.tsx` has no component tests. A regression would only show up in manual checks.

Do it after the demo, on its own branch, with the manual checks in section 6.

## 2. What the swap would do

- Demo Mode stays on `DemoPlayer` and `App`'s own `Engine`. The demo needs landmarks, phase and progress, which the facade does not expose. So `Engine`, `getConfig` and `engineRef` remain in `App.tsx`.
- Live webcam and screen share switch to `createEngine()`. The app calls `start(video, { numFaces, frameMirrored })`, subscribes to `onFrame` for overlay, evidence and throttled UI state, and forwards speech calls.
- `onFrame` carries the internal alert names (`AI_DETECTED`, `FALSE`). The UI labels keep working. Neutral names from `onEvent` would be unused in the app until a later change.

## 3. Gaps in the facade to close first

These are additions to `src/cv` only. Each needs a test.

| # | Gap | Why App needs it | Proposed change |
|---|---|---|---|
| 1 | Face lock | Screen share uses `requestLock`, `releaseLock` and the "Lock next face" button | Expose `requestLock(point)` and `releaseLock()` on the engine, forwarding to `Tracker` |
| 2 | Sample buffer | `EkgTrace` and `BlinkStats` read `tracker.samples`, which `Tracker.reset()` replaces | Expose `getSamples()` that reads the current array on each call. Do not capture the array once |
| 3 | Loop stats and delegate | `TelemetryPanel` shows FPS, target, latency and delegate | Add `loop` and `delegate` to `UiFrame`, or to `FrameObservation` |
| 4 | Model reuse | `App` keeps the landmarker across source switches and reloads only when `numFaces` changes. `stop()` closes the model in the facade, so each switch reloads it | Keep the landmarker when `numFaces` is unchanged, or make the close explicit and optional |
| 5 | Frame-quality guard (new since the first plan) | Main's `App.tsx` (commits `f836634` and `37a75f0`) skips the gaze log, strip crops, photos, close-ups and alerts while the video is unusable. During calibration it resets the tracker, and afterwards it empties the sample buffer. The facade has none of this | Move the guard into the facade, or expose a `shouldObserve` hook that the app sets. Moving it into the facade is the safer choice, because otherwise alerts could still fire from bad video |

Gap 5 also needs the video element in the frame callback. `observe()` and the strip capture read `video` directly. `onFrame` delivers only `track` and `engine`. Reading the video inside an `onFrame` subscriber runs in a microtask after the frame, which is later than App's synchronous read. Either read the frame inside the facade and pass it on, or accept a timing change and measure it.

## 4. App.tsx change list (approximate lines, current file)

| Lines (approx.) | Current code | Change |
|---|---|---|
| 1–75 | Imports of `startFrameLoop`, `loadLandmarker`, `Tracker`, `Engine`, `FaceLandmarker` type, `FrameLoopOptions` | Remove those imports. Keep `TrackOutput`, `EngineState`, `AlertEvent` types. Add the `src/cv` import |
| ~140–170 | Refs: `landmarkerRef`, `trackerRef`, `stopLoopRef`, `loopOptsRef`, `unwatchRef` (live path) | Remove the live-path refs. Keep `engineRef` for demo. Add a `cvRef` and a ref for the latest baseline |
| ~313–335 `teardown` | Stops the loop and unwatches. Stops the stream tracks | Call `cv.stop()`. App still stops the stream tracks |
| ~337–365 `startSpeech` | Calls `engine.addTranscript`, `trackerRef.setSpeechCadence`, `engine.onSpeechStart`, `engine.onSpeechEnd` | Route to the facade. The baseline cadence comes from the latest frame |
| ~443–460 `captureEvidence` | Reads the frame synchronously | Keep the synchronous read. Gap 5 decides where the frame comes from |
| ~499–631 `start` | Largest change. Starts the webcam or screen share, reuses or reloads the landmarker, resets tracker and engine, builds the per-frame loop, starts `startFrameLoop` | Call `cv.stop()` first, then `cv.start(video, { numFaces, frameMirrored })`. Handle `CvError`. Treat `start_aborted` as a stale run. Create the evidence session after `start` resolves. `numFaces` is 1 for webcam and 4 for screen share; mirroring comes from the explicit source control |
| ~575–627 frame callback | `detectForVideo`, `tracker.update`, `engine.step`, quality guard, evidence, overlay, throttled state | Replace with an `onFrame` subscription that keeps the quality, overlay, evidence and throttled state logic. The guard moves into the facade (gap 5) |
| ~645–670 `pause`, `resume` | Stops or starts `startFrameLoop`, resets `engine`, clears `tracker.samples` | `cv.pause()` and `cv.resume()`. Speech stop and start stay in App |
| ~671–770 `startDemo` | Demo path | No change |
| ~771–800 `endSession` | Builds the report | No change, apart from the stop call |
| ~955–965 keyboard | `1` and `2` call `engineRef.force` | Live path calls `cv.force`. Demo keeps `engineRef.force` |
| ~968–995 stage click, `getSamples`, `lockNextFace`, `releaseFaceLock` | Use `trackerRef` | Route to the facade (gaps 1 and 2) |
| Search `trackerRef.current.reset()` | `resetSession` | Call the facade's reset, or stop, and keep the demo `engineRef.reset()` |
| Search `landmarkerRef.current?.lm.close()` | Unmount effect | Call `cv.stop()` |

Estimated size: about 110 lines changed in `App.tsx` across about 14 hunks, plus about 80 lines and 8 to 10 tests in `src/cv`. The earlier estimate was made before main's frame-quality change, so the App part may be larger.

## 5. Risks

| Risk | Detail | Mitigation |
|---|---|---|
| Frame-quality guard lost | Alerts and photos could come from unusable video | Gap 5 closed and tested before the swap |
| Overlay timing | Subscribers run in a microtask after the frame. The overlay draws from that callback | Check on camera that the iris rings do not trail |
| Evidence photos | `annotateFrame` reads the video synchronously. An `onFrame` subscriber may run after the video frame advances | Gap 5 decides the frame source. Trigger a test alert and inspect the photo |
| Eye close-ups and gaze log | `captureEyeCloseup` and `observe` read the frame and landmarks | Same as above, plus a check of the strip and gaze log |
| Speech cadence | Same calls in the same order, but the baseline cadence now comes through a different path | Test with speech on |
| Calibration restart on source switch | `start()` while running or paused behaves differently from App's current flow. The model reloads on every switch | Always call `stop()` first. Gap 4 decides about model reuse. Test a camera switch |
| numFaces 1 versus 4 | The facade defaults to 2. If App forgets to pass it, a webcam session gets face boxes and `multiple_faces` | Pass it explicitly. Test one face and one face in a four-face model |
| State drift | The facade can pause itself (`processing_failed`, device loss) while App's `paused` flag is false | Subscribe to `onStateChange` and keep the two in step |
| Double device-loss handling | App's `watchStreamEnd` and the facade's both fire | Keep one owner. App's watcher is the one that shows "SIGNAL LOST" |
| React StrictMode | `main.tsx` uses `React.StrictMode`, so effects run twice in development | Create the engine lazily, and make `start`, `stop` and the unmount effect safe to run twice |
| Force keys in live mode | `force` marks events `forced: true`. Live mode must not show them as real findings | Keep the demo and debug labels |
| Capture API change | `startWebcam` no longer takes `withAudio` (main, `src/capture/sources.ts`). App already follows this | No action beyond keeping App on the new signature |

## 6. Rollback

1. Before starting, tag the current commit: `git tag pre-cv-swap <commit>`. Use the commit that is on `feat/cv` at the time.
2. Do the swap on `feat/cv-app-swap`, cut from `feat/cv`. Keep it out of `main` until the manual checks in section 7 pass.
3. Put the `App.tsx` change in one commit, and the `src/cv` gap fixes in separate commits, so each can be reverted alone.
4. To roll back, run `git revert <swap-commit>` on the branch that carries it. Do not reset or force-push shared branches.
5. Session storage and the evidence format do not change, so no data migration is needed.
6. Do not keep both code paths behind a runtime flag. It adds about 60 lines and a second path to test.

## 7. Manual checks after the swap

Run these from `docs/VERIFICATION.md`. None of them run in automated tests.

- **Section 2, Demo Mode:** confirms demo is unaffected. The demo should still show two alerts, the report, and the same timeline.
- **Section 3, Network tab with speech off:** no new requests to other hosts, and the same same-origin files.
- **Section 6, Webcam calibration and a live run:** model loading, the overlay tracking the face, blink statistics, pause and resume with no recalibration, signal lost with a restart, camera switch, and photos in the final report.
- **Section 7, Zoom / Teams tab share:** the face-lock group appears with two or more faces, "SUBJECT LOCKED" moves when a face is clicked, and "Lock next face" and "Release lock" work.
- **Section 8, Keyboard-only pass:** keys 1 and 2 raise a scenario only when the quality state is ok, and the shortcut checkbox turns them off.
- **Section 9, Screen reader announcements:** pause, resume and band changes are still announced.
- **Section 12, Eye evidence in the PDF:** close-ups and the strip still appear, with the same labels.
- **Section 14, Video quality guard:** a covered or dim camera blocks evidence and alerts, and the guard message appears. This is the check that gap 5 protects.
- **Section 15, Results log:** record the results in the log.

Also run `npm test`, `npm run lint`, `npm run check:network` and `npm run check:tokens`. Lint is the only one of these that would catch a bad prop or signature change.
