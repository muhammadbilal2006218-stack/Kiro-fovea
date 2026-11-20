# UI Theme: Design

## Layout

Main grid: left, video with overlay and face-lock; center, iris-scope and gauge; right, telemetry, transcript and contradiction side-by-side; bottom, EKG gaze trace. Header: source toggle, Demo toggle, mute, End Session, Wipe.

## Components (`src/ui`)

`ConsentBanner`, `SourceToggle`, `VideoStage`, `IrisScope` (SVG, pupil radius from openness), `Gauge`, `WhyPanel`, `DebugPanel`, `EkgTrace` (canvas, ring buffer), `Stamp` (CSS keyframes, 600 ms, `clip-path` slices with `mix-blend-mode` RGB split), `Telemetry`, `TranscriptPanel`, `ErrorState`, `CompatNotice`, `CrtOverlay`.

## Theme

- `tailwind.config.ts` holds the tokens from style.md. CSS uses `theme()` or Tailwind classes only.
- Fonts self-hosted in `public/fonts`.
- Reduced motion handled via Tailwind `motion-reduce:` variants plus a `useReducedMotion` hook for canvas animations.

## Demo mode (`src/demo`)

- `scenario.ts`: scripted timeline of synthetic `GazeSample`s and transcript lines: 0-10 s calibration, 12-25 s yellow rise, 25-45 s reading pattern -> AI DETECTED, 50-70 s contradiction + darting -> FALSE, 75 s end, then PDF. Runs through the real detectors and fusion, so the demo exercises the real pipeline. A video frame placeholder canvas is used for evidence images.
- Shortcuts: `1` force AI DETECTED, `2` force FALSE, `D` debug, `M` mute. Forced alerts are labeled "MANUAL" in the log and bypass nothing in the 75% rule unless Demo Mode is on, where they are flagged "SIMULATED".

## Audio (`src/audio`)

Oscillator + filtered noise + slow LFO drone; short dissonant sting on alert. `AudioContext` resumed on first click or keypress.
