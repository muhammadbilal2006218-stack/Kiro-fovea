# Structure

```
.kiro/
  specs/<feature>/{requirements,design,tasks}.md   capture, tracking, detection-engine, confidence-gauge,
                                                   evidence-capture, pdf-report, ui-theme, frontend-contract
  steering/{product,tech,structure,style}.md
  hooks/*.json                                     Kiro v1 hook files (see the README, Hooks)
.githooks/pre-commit                               git hook: runs both guard scripts
docs/                                              DEMO_SCRIPT.md, VIDEO_OUTLINE.md, VERIFICATION.md
public/models/                                     face_landmarker.task + wasm/ (same origin, no CDN)
scripts/check-no-network.mjs                       network-API guard (npm run check:network)
scripts/check-tokens.mjs                           raw-hex guard (npm run check:tokens)
src/
  capture/    getUserMedia / getDisplayMedia, permission helpers, frame loop, FPS governor, face select, compat
  tracking/   model loader, features (EAR, iris, head pose, gaze), blink, saccades, baseline, overlay, tracker
  detectors/  pure functions: reading, darting, blink spike, dwell, latency, claims and contradictions (+ *.test.ts)
  fusion/     config.ts, configStore.ts, fuse.ts (weights, smoothing, bands), alertGate.ts, engine.ts
  cv/         experimental thin facade, adapters, mock engine and standalone debug harness; not yet wired into App
  speech/     SpeechRecognition wrapper (opt-in, auto-restart)
  evidence/   frame annotation, event store (memory + IndexedDB), image cap, plain-English explanations
  monitoring/ out-of-frame and possible-phone-use checks: pure modules (config, outOfFrame, phoneUse, monitor, incidents), the
              useInterviewMonitoring hook, and the optional object detector wrapper (+ *.test.ts)
  report/     observationSummary.ts (counts, time in each band, signals involved), timelineChart.ts, buildReport.ts (jsPDF)
  demo/       scripted scenario, player, synthetic gaze and face drawing
  audio/      Web Audio alert synth, mute, unlock
  theme/      tokens.ts (single source for the colors)
  ui/         screens (LandingScreen, SetupScreen, CalibrationPanel), dashboard panels, notices, contract.ts
  App.tsx     screen state, capture and tracking wiring, session control (start, pause, resume, end, wipe)
  main.tsx, index.css
```

## `src/cv/` status

`src/cv/` is an experimental thin facade over capture, tracking, detectors and fusion. It has a versioned draft contract, mock engine, tests and a standalone harness. The production application has **not** switched to it: `src/App.tsx` still owns capture, quality gating, monitoring, evidence and the live tracker/fusion wiring. See `docs/FACADE-SWAP-PLAN.md`. Until a separately validated swap, frontend code must not assume that importing the facade replaces the current App pipeline.

## Rules

- **Imports between `src/` folders** (checked by scanning the non-test imports; test files may import more):
  - `detectors`, `capture` and `audio` import nothing from other `src/` folders.
  - `tracking` imports `capture` (the face picker), `detectors` and `theme`.
  - `fusion` imports `detectors`. `speech` imports `capture` (compat check).
  - `evidence` imports `detectors`, `fusion`, `tracking` and `theme`, and the incident types (type-only) from `monitoring`.
  - `report` imports `evidence`, `fusion` and `theme`, and the incident wording and types from `monitoring`.
  - `monitoring` imports `detectors` (pure helpers only), `evidence` (gaze direction and the incident types) and `capture` (the face box type). It does not import `fusion` or `tracking`. The pure modules in it import nothing from `ui`, and take the detector config as an argument.
  - `demo` imports `detectors`, `fusion`, `tracking` and `theme`.
  - `cv` imports `capture`, `tracking`, `detectors`, `fusion`, and `demo` for the mock; only its debug harness imports `theme`.
  - `ui` imports the others, and takes shared types from `ui/contract.ts`. Production UI does not use the CV facade yet.
- `detectors` must stay free of DOM, clocks and imports from the other folders.
- One spec per feature area; code folder names match spec names where possible.
- Do not create new top-level folders without updating this file.
