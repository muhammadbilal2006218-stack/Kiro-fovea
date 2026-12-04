---
inclusion: fileMatch
fileMatchPattern: "src/cv/**"
---

# CV Engine: Module Boundaries

- Ownership: `src/cv/**` belongs to the CV developer. The frontend developer owns the rest of `src/` (React, Vite, UI, camera/screen-share UI, charts, reports).
- `src/cv/` is a thin facade over the existing `src/capture`, `src/tracking`, `src/detectors` and `src/fusion` code. It composes and adapts them. It does not reimplement tracking, detection or fusion.
- Allowed imports from `src/cv/`: `capture`, `tracking`, `detectors`, `fusion`, `demo` (mock engine only), and `theme/tokens` (debug harness under `src/cv/debug/` only, for colors). Not allowed: React, `src/ui`, `src/App.tsx`, `evidence`, `report`, `speech`, `audio`. Dependency direction: `ui -> cv -> fusion/tracking/capture -> detectors`.
- Do not edit existing modules, frontend files, `package.json` scripts, bundler config or shared steering without the owner's agreement. Changes to existing modules are proposed to their owner, with data.
- The alert gate stays in `src/fusion/alertGate.ts`. `src/cv/` must not compare confidence to an alert threshold or read `cfg.alert`.
- The clock is `performance.now()`. Session-relative times are derived from it as `clockMs - originMs`. No other clock source.
- The facade is merged but remains experimental and is not yet wired into `App.tsx` (see `docs/FACADE-SWAP-PLAN.md`). Until that separately validated swap, the existing production App may continue its direct capture/tracking/fusion imports. Any new frontend use of facade functionality must import only from `src/cv/index.ts`. Data crossing the future boundary uses `src/cv/types/`, versioned by `CONTRACT_VERSION`; breaking changes need frontend agreement.
- The frontend owns capture (`getUserMedia`, permission UI) and the `<video>` element. The facade receives the `HTMLVideoElement`, reports problems through `start()` rejection and `onError`, and renders no UI. Debug drawing lives only in the standalone harness under `src/cv/debug/`.
- Adapters are pure functions or small state machines with injected clocks, so they are testable without a camera or MediaPipe.
- All processing is local. `npm run check:network` must stay green.
- Resources (frame loop, landmarker, timers, listeners) must be released in `stop()`.
