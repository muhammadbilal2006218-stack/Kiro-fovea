# PR: CV engine facade, debug harness and raw recorder

Branch: `feat/cv`, merged with `origin/main` at `37a75f0`. Head at the time of writing: `2d55fda`.

## What this PR adds

All new code is under `src/cv/`, plus specs, steering and a hook under `.kiro/`, and this document.

**Facade (`src/cv/`)**
- `index.ts`: `createEngine()`, `createMockEngine()`, `mapCaptureError()`, and the public types.
- `engine.ts`: the real engine. It calls `loadLandmarker`, `Tracker`, `Engine` and `startFrameLoop` in the same order as `App.tsx`. Lifecycle is `idle`, `starting`, `running`, `paused`, `stopped`. Errors are `model_load_failed`, `source_not_ready`, `device_lost`, `invalid_state`, `start_aborted` and `processing_failed`. Every dependency is injected, so tests need no camera or model.
- `defaults.ts`: the production wiring. It is the only file that names the real constructors and `performance.now()`.
- `uiOnly.ts`: the UI-only `onFrame` subscription (`track`, `engine`, `alert`). It is not part of `FoveaEngine`, not versioned with the contract, and excluded from the claims scan.
- `types/index.ts`: contract types, still marked `1.1.0-draft`.
- `adapt/`, `pipeline.ts`, `mock.ts`, `hub.ts`, `clock.ts`: adapters from the tracker and fusion output to observations, neutral events and the session summary. The mock plays the existing demo scenario through the same adapters.
- `claims.test.ts`: scans `src/cv` strings and identifiers for verdict language, and the text the engine emits.

**Harness and recorder (`src/cv/debug/`, not part of the app)**
- A standalone page with its own Vite config, served on port 5174.
- Live readouts: delegate, `numFaces`, FPS, governor target, loop latency, detector timing, start time, calibration reason, and a "Raw sign test" row.
- Signals table from the engine's `EngineState`, and an alert-gate table that shows only what the engine reports.
- Measurement windows (30 s) that produce a markdown table, and a 60 s raw recorder that saves one JSON row per frame.

**Specs, steering and hooks**
- `.kiro/specs/cv-engine/`: requirements, design, tasks, and the delegate-override proposal for the frontend developer (not applied).
- `.kiro/steering/cv-module-boundaries.md` and `cv-responsible-claims.md`.
- `.kiro/hooks/cv-claims-check.json`: runs the claims test on save of `src/cv` `.ts` files.

## What this PR does not change

Verified with `git diff origin/main HEAD` on the paths below. Nothing differs from `origin/main`:

- `src/tracking/`
- `src/capture/`
- `src/detectors/`
- `src/fusion/`
- `src/ui/`
- `src/report/`
- `src/evidence/`
- `src/App.tsx`
- `src/demo/`
- `src/theme/`
- `src/main.tsx`
- `package.json` and the build and test configuration

Every change in this branch is under `src/cv/`, `.kiro/` or `docs/`. The only change outside `src/cv/` and `.kiro/` is this document and `docs/FACADE-SWAP-PLAN.md`.

`App.tsx` still uses its own pipeline. The facade is not wired into the app yet (see `docs/FACADE-SWAP-PLAN.md`).

## Contract meaning change: gaze.x and gaze.direction

This is the one change that affects existing behavior, and it needs the frontend developer's approval.

- `gaze.x` is now `-GazeSample.ah`. `x > 0` means the subject's own right. On an unmirrored camera that is image-left.
- `gaze.direction` uses the same convention. `ah > 0` now gives `left`, and `ah < 0` gives `right`.
- `gaze.y` and `direction` up/down are unchanged. `y > 0` is down.
- The tracker's own `ah` is unchanged and still uses camera-image convention (`ah > 0` is image-right). `src/tracking` was not edited.
- Updated in `src/cv/adapt/observation.ts`, `src/cv/types/index.ts`, the observation and summary tests, and design section 2.

**Not checked on a real camera yet.** The sign convention was derived from the code, not from a recording. The "Raw sign test" row in the harness is there to confirm it: look right, and `x` should go positive and `ah` negative on an unmirrored camera.

**Possible effect on detectors (not changed here).** `src/detectors/reading.ts` looks for a slow rise in `ah` followed by a fast fall. Real left-to-right reading on an unmirrored camera produces the opposite sign, so the reading signals may not fire on real reading. This is a suspicion from the code and has not been measured. Fixing it belongs to the detector owner, and needs a recording first.

## Harness and recorder

- Calibration row: explains why calibration is or is not advancing (running, complete, no face, face not selected, restart count), using the existing 10 s constant.
- Signals table: confidence (0 to 100), band (neutral label), reading composite, the nine engine signals, per-signal points, and the reading cycles count. Values above 0.5 on a 0 to 1 scale are amber and marked. The cycles count is recomputed with the existing reading detector, because `EngineState` does not expose it.
- Gate table: active state, categories, sustained flags, alerts passed this frame and this session. It does not evaluate the gate.
- Record 60 s raw: one row per frame with `t`, `ah`, `av`, `blink`, `openness`, `confidence`, all signal values, `cycles`, and the raw gaze sample. The file is named `fovea-raw-<label>-<date>-<time>.json`. Metadata holds the baseline, machine, delegate and `numFaces`.

## Tests

- `src/cv`: 138 tests in 10 files. These cover the facade (38), the mock and its lifecycle, the adapters, the summary rules, the claims scan, and the harness helpers (calibration, signals, recorder, measurement).
- Whole suite: 400 tests in 26 files, all passing. The rest come from `origin/main`.
- Checks run on the head commit: `npm test`, `npm run lint`, `npm run check:network` and `npm run check:tokens` all pass.
- Limit: Vitest does not type-check. The `startWebcam` signature change on `main` was only caught by `npm run lint`. Keep lint in every check.

## Not verified on real hardware

These need the demo laptop (Windows 10 Enterprise 22H2, Intel Core i5-1235U, 8 GB RAM, Intel UHD Graphics, no dedicated GPU) and a real camera:

- Whether MediaPipe loads on the GPU or falls back to CPU, and whether the GPU is slower than CPU on this iGPU.
- FPS, loop latency and detector timing for 1 face and 4 faces. Nothing has been measured. No FPS target is promised.
- The sign of `x` and `direction` for left and right, and whether head yaw and eye sign agree.
- Calibration completing in a real session. A reported stall at "calibrating" was investigated in code. The likely cause was the harness status cell, which switched straight to "tracking" when calibration finished. The status text was changed, but the reported case has not been re-checked on camera.
- The overlay drawing in step with the video.
- Recorder downloads, and whether recording slows the frame loop.
- Pause, resume, device loss and camera switching, with the real stream events.
- Behavior in Chrome and Edge. Only the logic has been tested, with fakes.
- Any of the four facade gaps and the frame-quality guard. These only matter for the App swap, which has not been done.
