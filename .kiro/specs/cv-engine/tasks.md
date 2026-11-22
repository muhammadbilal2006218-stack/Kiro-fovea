# CV Engine: Implementation Tasks (revision 2)

Status: APPROVED. Milestones 0 and 1 are done and waiting for review. M2 and M3 come next.
Supersedes the first task list. `requirements.md` and `design.md` were revised to match (task 0.5).

## Decisions
- Branch: `feat/cv` from `origin/feature1-frontend`. `feature1-frontend` and `frontend1-feature` are not modified.
- Neutral event names only: `possible_off_screen_reading`, `unusual_movement_pattern`. The fusion engine's internal alert names appear only in `src/cv/adapt/alertMap.ts`.
- Pass-through: `addTranscript`, `setSpeechCadence` and `force` (debug/demo only, events carry `forced: true`). I also pass through `onSpeechStart` and `onSpeechEnd`, because `App.tsx` calls them and the latency signal needs them.
- v1 events: gated alerts, `face_not_detected`, `multiple_faces`. No per-signal events.
- The claims-test hook is shown in design section 10 and is not created until you approve it.

## Approach

The repo already has working tracking code, on `origin/feature1-frontend` (not on `main` or this branch yet). `src/cv/` is a thin facade over it. Nothing in `src/tracking`, `src/capture`, `src/detectors` or `src/fusion` is rewritten.

| Contract concept | Comes from existing code |
|---|---|
| `FrameObservation` | `TrackOutput` (`status`, `sample: GazeSample`, `faceBoxes`, `baseline`, `calibration`, `telemetry`) plus `LoopStats` and `Delegate` |
| Gaze, blink, head pose fields | `GazeSample` (`ah`, `av`, `gx`, `gy`, `yaw`, `pitch`, `blink`, `openness`), `telemetry.blinkRatePerMin` |
| Events (`onEvent`) | `EngineState` and its `alert` (already passed through `src/fusion/alertGate.ts`), plus `TrackOutput.status` and `faceBoxes` |
| Lifecycle | `loadLandmarker` + `Tracker` + `Engine` + `startFrameLoop`, composed in one place (today that is inside `App.tsx`) |
| Errors | `CaptureError` and `watchStreamEnd` from `capture/sources.ts`, model load failure from `loadLandmarker` |

Rules for the facade:
- **Clock.** `performance.now()` is the only clock. The frame loop already passes it as `t`. The facade records `originMs` at `start()` (or takes `config.originMs`, so it can share the origin `App.tsx` already keeps). `timestampMs = t - originMs`. Raw `t` is also exposed as `clockMs`. No other clock source.
- **Alert gate.** `shouldSnapshot` in `src/fusion/alertGate.ts` stays the only alert decision. The facade never compares confidence to a threshold and never reads `cfg.alert`. A gated alert reaches the contract only as the `alert` that `Engine.step` returns.
- **No new detection logic.** The facade maps and relays. Labels derived from existing values (for example gaze direction) reuse `isOffScreen` limits from `detectors/dwell.ts`, not new constants.
- **No edits** to existing modules, `App.tsx`, `package.json` scripts or shared steering without the owner's agreement.
- **No network.** Only the existing `loadLandmarker` touches the model. `npm run check:network` must stay green.

## Contract v1 changes forced by the existing code (to send to the frontend developer)

| v1 as written | Change | Reason |
|---|---|---|
| `maxProcessingFps` in `CvConfig` | Removed. `processingFps` and `targetFps` (30 or 15) are reported from `LoopStats`. | `fpsGovernor` already owns throttling. A second cap would fight it. |
| `CalibrationSession`, `calibrate()` | Removed. Replaced by `calibration: { progress: 0..1, complete: boolean }` on observations. | Calibration is the automatic 10 s baseline (`tracking/baseline.ts`). There are no user-driven targets. |
| `headPose.roll` | Removed. | `headPose()` returns yaw and pitch only. |
| `trackingQuality` | Removed from v1. | No such value exists. Inventing one would be new logic. Revisit after M3 data. |
| `timestampMs` excludes paused time | `timestampMs = t - originMs`, wall clock, pauses included. | Matches `App.tsx` (`tMs = t - origin`) and the evidence and PDF timelines. |
| `blink.ratePerMinute` null until 15 s | Null while calibrating, then `telemetry.blinkRatePerMin`. | The tracker uses a 10 s minimum window. |
| `gaze.direction` and `x`, `y` | `x`, `y` = `ah`, `av` in degrees. `direction` is derived with the `isOffScreen` limits. Both are relative to the subject's own baseline. | `GazeSample` carries degrees, and thresholds are per subject. |
| Event types | Neutral names only (see 0.3). Gated alerts are marked `gated: true`. | See 0.3. |
| Frame-loop and capture ownership | `start(video, ...)` still takes the frontend's `<video>`. The facade runs the frame loop and model. | Matches the pause and resume logic `App.tsx` already has. |
| New | `simulated: boolean` on observations. | Demo Mode data must be labeled. |
| New | `pause()` and `resume()` | Replaces the outside mutation of `tracker.samples` that `frontend-contract/design.md` flags. |

## Milestone 0: Alignment (no code)
- [x] 0.1 Branch `feat/cv` cut from `origin/feature1-frontend`. Nothing was merged into or modified on `feature1-frontend` or `frontend1-feature`.
- [ ] 0.2 (waiting for you to share) Send the changes table above, plus design 4.3 to 4.6 (event delivery, lifecycle, edge cases, summary rules), to the frontend developer. Freeze contract v1.1 only after they approve.
- [x] 0.3 **Naming decision (resolved: neutral names only).** `fusion/engine.ts` defines `AlertType = 'AI_DETECTED' | 'FALSE'`, and the UI shows them. The project brief and `cv-responsible-claims.md` forbid those verdicts. The facade will not expose them. Proposed mapping: `AI_DETECTED` to `possible_off_screen_reading`, `FALSE` to `unusual_movement_pattern`, with the neutral explanation and limitations text. The internal names stay unless the frontend developer agrees to rename them, which is their call. The claims test covers `src/cv/` only.
- [x] 0.4 (written in design section 8, for the frontend developer to apply) Propose to the frontend developer (do not edit) a one-line addition to `.kiro/steering/structure.md` for `src/cv/` (facade over capture, tracking, fusion) and the dependency rule `ui -> cv -> fusion/tracking/capture`.
- [x] 0.5 Revised `requirements.md` and `design.md` to match this document (remove the rebuilt modules, adopt the changes table).

## Milestone 1: Contract types and mock engine (no camera, no MediaPipe)
- [x] 1.1 `src/cv/types/`: contract v1.1 types and `CONTRACT_VERSION`. Types only.
- [x] 1.2 `src/cv/clock.ts`: session clock helper (`originMs`, `timestampMs = t - originMs`). The clock source is injectable for tests and defaults to `performance.now`.
- [x] 1.3 `src/cv/adapt/observation.ts`: pure `TrackOutput` + `LoopStats` + `Delegate` -> `FrameObservation`. Gaze direction from the existing `isOffScreen` limits. No-face and calibrating cases per design 4.5.
- [x] 1.4 `src/cv/adapt/events.ts`: stateful adapter, `EngineState` and `TrackOutput` -> `CvEventUpdate` (started, updated, ended, stable `id`). Sources: the gated `EngineState.alert` and the `aiActive` and `falseActive` flags, `status === 'no-subject'`, and `faceBoxes.length > 1`. No thresholds on gaze or blink values. Per-signal indicators are not exposed in v1 (decision). `multiple_faces` and `face_not_detected` use the debounce in `EVENT_TIMING`.
- [x] 1.5 `src/cv/adapt/summary.ts`: incremental `SessionSummary` with the null and `dataSufficiency` rules from design 4.6.
- [x] 1.6 `createMockEngine()`: plays `src/demo` scenarios (`DemoPlayer` with the real `Engine`) through the same adapters, so mock and real output share one code path. Observations carry `simulated: true`. Same lifecycle rules as the real engine.
- [x] 1.7 Tests (Vitest, beside the code like the existing `*.test.ts`): adapters with synthetic `TrackOutput`, event id stability, summary null rules, mock lifecycle, no-face and calibrating observations.
- [x] 1.8 Claims test for `src/cv/` (product claims only, per R7.4): string and template literals, identifiers, union members, emitted `explanation` and `limitations`. Ignores comments, `.kiro/` and `docs/`.
- [ ] 1.9 (waiting for you to share) Hand the mock engine to the frontend developer: `createMockEngine` from `src/cv`.

**Test M1 (done):** `npm test` (144 tests, 50 of them in `src/cv`), `npm run lint`, `npm run check:network` and `npm run check:tokens` pass. No tracked file was modified.

## Milestone 2: Facade over the real pipeline
- [ ] 2.1 `src/cv/index.ts`: `createEngine()`. State machine and subscriptions per design 4.4 (`onObservation`, `onEvent`, `onError`, `onStateChange`, unsubscribe, subscriber isolation).
- [ ] 2.2 `start(video, config)`: call `loadLandmarker`, create `Tracker` and `Engine` (config through the existing `fusion/configStore`), run `startFrameLoop`. The `process` callback follows the same order as `App.tsx`: `detectForVideo` -> `Tracker.update` -> `Engine.step` -> adapters -> emit. Accept `originMs`. Validate video readiness with `videoReadyTimeoutMs`.
- [ ] 2.3 `stop()`, `pause()`, `resume()`: one place for the sequence `App.tsx` does by hand (stop loop; on resume `Engine.reset()`, clear `tracker.samples`, restart the loop). Closes the landmarker on `stop()`. No edits to `Tracker` or `Engine`.
- [ ] 2.4 Errors: `device_lost` through `watchStreamEnd`, `model_load_failed` from `loadLandmarker`, `source_not_ready` timeout, `invalid_state`, `start_aborted`, and `processing_failed` after repeated frame exceptions. Errors before start resolves reject `start()`, later ones go to `onError`.
- [ ] 2.5 Speech and forced-demo hooks: decide with the frontend developer whether the facade passes through `addTranscript`, `onSpeechStart`, `onSpeechEnd`, `setSpeechCadence` and `force`, or whether `App.tsx` keeps a handle on the `Engine` and `Tracker`. Speech stays outside the CV scope. The facade must not stop `App.tsx` from using it.
- [ ] 2.6 `getSummary()` wired to the aggregator.
- [ ] 2.7 Tests with injected fakes for `loadLandmarker`, `startFrameLoop` and the clock: start and stop sequence, abort during start, double start, pause and resume resets, device loss, emitted timestamps equal `t - originMs`, and a check that the facade never reads alert thresholds.
- [ ] 2.8 Migration note for the frontend developer on swapping `App.tsx` over to the facade. The swap is their change. I do not edit `App.tsx`.

**Test M2:** unit tests with fakes. Then one live run in the standalone harness (M3) to confirm the real sequence works.

## Milestone 3: Real-camera testing
- [ ] 3.1 Standalone harness: `src/cv/debug/harness.html` and its own `vite.cv-harness.config.ts`. It does not change the app's `vite.config.ts` or `index.html`. It shows landmarks by reusing `tracking/overlay.ts`, and shows the facade's observations, events, `processingFps`, `targetFps` and delegate (GPU or CPU).
- [ ] 3.2 Performance measurements on the demo laptop in Chrome and Edge on Windows: GPU and CPU paths, FPS and latency from `LoopStats`, how often the governor drops to 15 FPS. Recorded in `docs/cv-validation.md`. No FPS promise before this.
- [ ] 3.3 Lifecycle tests on the real camera: 50 start/stop cycles, pause/resume, unplugging the camera, permission revoked, covering the lens, two faces. Check tracks, listeners and memory.
- [ ] 3.4 30-minute soak: memory and FPS.
- [ ] 3.5 Accuracy checks, measure only: 5-target gaze test for the direction label, a 20-blink count per person, glasses and dim light. Problems in `src/tracking` or `src/detectors` are reported to their owner with data. I do not patch them.

## Milestone 4: Threshold tuning and demo
- [ ] 4.1 Record `GazeSample` fixtures from the harness for at least 3 people: normal answering, reading from the side or below, looking away, no face. Replay them through `Engine.step` in tests, the way the existing tests do.
- [ ] 4.2 Propose threshold changes as a diff to config values only (`src/tracking/config.ts`, `src/fusion/config.ts`), with the fixture evidence. Apply only after the owner approves. No logic changes.
- [ ] 4.3 `docs/cv-validation.md` and the limitations text (gaze is relative to the subject's baseline, blink recall depends on FPS).
- [ ] 4.4 Calibration check with the frontend's `CalibrationPanel`: progress and the move to the dashboard on `baseline`.
- [ ] 4.5 Final claims review across `src/cv/` and any UI text that shows CV output. Resolve the open naming issue (0.3).

## Tasks removed from the first list
| Removed | Existing code that covers it |
|---|---|
| `camera/` FrameSource, throttle, drop-if-busy | `capture/frameLoop.ts`, `capture/fpsGovernor.ts` |
| Camera error mapping, permission handling | `capture/sources.ts` (`CaptureError`, `watchStreamEnd`, `watchPermission`) |
| `face/` MediaPipe init, GPU then CPU, largest-face policy | `tracking/modelLoader.ts`, `capture/faceSelect.ts` |
| `eyes/` landmark maps, EAR, iris position | `tracking/landmarks.ts`, `tracking/features.ts` |
| `headpose/` matrix decomposition | `tracking/features.ts` (`headPose`) |
| `gaze/` iris ratio, head compensation, filters, classifier | `tracking/features.ts` (`combinedGaze`), `detectors/dwell.ts` |
| `CalibrationSession` and the fitting code | `tracking/baseline.ts` (10 s automatic baseline) |
| `blink/` EAR FSM and rate window | `tracking/blink.ts`, `Tracker` blink times |
| `movement/` saccade and dwell detection | `tracking/saccades.ts`, `detectors/dwell.ts`, `detectors/darting.ts` |
| `analysis/` event rules and confidence | `detectors/*`, `fusion/engine.ts`, `fusion/alertGate.ts` |
| Own `utils/` filters and ring buffer | `Tracker.samples` ring buffer (`bufferSize` 600) |
| M0 task "scaffold a project" and tooling setup | `package.json` with Vite, Vitest, TypeScript already exists |

## Hooks
Existing hooks (`detector-tests`, `no-network-guard`, `ui-style-check`) stay as they are and already cover `src/**`. `detector-tests` does not trigger on `src/cv/**`.
- [ ] H.1 (shown in design section 10, waiting for your approval) One new hook, `.kiro/hooks/cv-claims-check.kiro.hook`: on save of `src/cv/**/*.ts`, run only the claims test (`vitest --run src/cv/claims`). Read-only. It touches nothing outside `src/cv/`. Shown to you before it is created, after task 1.8.
- My earlier type-check-and-test hook is dropped, because `npm run lint` and `npm test` already exist and the existing hooks run them.

## Open questions
1. Frontend developer: `start(video)` ownership, a UI-only `onFrame` subscription for landmarks and raw alerts (design section 8), and displaying `limitations`.
2. Demo laptop model, for the M3 measurements.
3. Hook H.1: approve or change.
