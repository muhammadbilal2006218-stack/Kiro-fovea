# UI Theme: Design

## Navigation

`src/App.tsx` holds a `screen` state: `landing | setup | calibration | dashboard`. There is no router.

- Landing -> Setup ("Begin setup", or "Try demo mode" which preselects the demo source).
- Setup -> Calibration (Start). A failed start returns to Setup with the error shown.
- Calibration -> Dashboard, automatically, when the tracker freezes a baseline. Cancel returns to Setup (first calibration of a session, which discards the empty session) or to the Dashboard (re-calibration inside a running session).
- Dashboard -> Setup, after "Wipe session data" or "Exit demo".
- Every source start goes through Calibration, including switching camera or source mid-session, because it re-measures the baseline.

The video stage (`<video>`, demo canvas and overlay canvas) is the first child of one grid that serves both the Calibration and Dashboard screens, and is hidden (not unmounted) on Landing and Setup. The frame loop holds the video element, so it must never be remounted.

## Screens and components (`src/ui`)

| Screen | Components |
|---|---|
| Landing | `LandingScreen`, `CompatNotice` |
| Setup | `SetupScreen` (source radios, camera select and "Check camera", speech checkbox, consent checkbox), `CompatNotice`, `ErrorState` |
| Calibration | `CalibrationPanel` (SVG progress ring, status, guidance, Cancel) next to the stage |
| Dashboard | `SessionTimer`, `Gauge`, `IrisScope`, `AlertBanner`, `EventTimeline`, `EkgTrace`, `BlinkStats`, `TelemetryPanel`, `TranscriptPanel`, `WhyPanel`, `Stamp`, `DebugPanel`, `ReportPreview`, plus `InfoNote` and `ErrorState` for notices |

Shared: `CrtOverlay`, `useReducedMotion`, and `contract.ts` (type-only re-exports so components import shared types from one place; see the frontend-contract spec).

## Dashboard layout

A 12-column grid on wide screens: the stage (7 columns) and a Gauge, IrisScope and Alerts stack (5); the full-width event timeline; the gaze trace (6), blink statistics (3) and telemetry (3); the transcript (6) and the Why? panel (6). Two columns on tablet and one on phones. Controls sit in a group above the grid: Start, Pause/Resume, End session + report, Exit demo (demo only), Preview report, Wipe, Sound. A smaller row switches source and camera.

## Theme

- `tailwind.config.ts` takes its colors from `src/theme/tokens.ts`, the single source for the tokens in style.md. CSS and components use Tailwind classes or the `colors` import only.
- Fonts (IBM Plex Mono and VT323) are bundled from `@fontsource` packages by Vite. There is no `public/fonts` folder and no runtime font CDN.
- Reduced motion is handled with Tailwind `motion-reduce:` variants, a `@media (prefers-reduced-motion)` block in `index.css`, and the `useReducedMotion` hook for canvas animation and inline transitions.
- The CRT overlay is deliberately light (scanlines 20% black, vignette starting at 70% and reaching 50% black at the extreme corners). It can be switched off from the footer and is hidden under `prefers-contrast: more`.

## Demo mode (`src/demo`)

- `scenario.ts` builds about 60 seconds of seeded synthetic `GazeSample`s and two transcript lines: 0-16 s steady (calibration ends at 10 s), 16-29 s reading pattern (yellow at about 20 s, red at about 23 s, POSSIBLE AI READING at about 26.5 s), 29-37 s steady, 37-47 s darting with the second claim at 39 s (POSSIBLE INCONSISTENCY at about 40 s), 47-60 s steady, then the report. The player runs these through the real detectors, fusion and alert gate, so the demo exercises the real pipeline.
- A stylized face drawn on a canvas, labeled "SIMULATED SUBJECT", stands in for video. The evidence photos in a demo report are of that drawing.
- Shortcuts (Dashboard only): `1` force POSSIBLE AI READING, `2` force POSSIBLE INCONSISTENCY, `D` debug, `M` mute. A forced scenario raises the signals through the real engine. It is labeled "manual scenario" in the alerts and in the report, and it does not bypass the 75% rule. They can be switched off with the footer checkbox.

## Audio (`src/audio`)

A 1.8 s sound built from two dissonant sawtooth oscillators and a sine with vibrato through a sweeping low-pass filter, plus a short noise burst. POSSIBLE AI READING glides up, POSSIBLE INCONSISTENCY glides down. The `AudioContext` is resumed on the first pointer or key event. A mute toggle (button and `M`) silences it.

## Accessibility

Focus moves to each screen's heading on a change, with a skip link on live screens. The report preview makes the rest of the page inert while open. A polite live region announces calibration complete, pause, resume and band changes (after a band has held for 1.5 s). Alerts use an assertive live region. See style.md for the contrast rules and the measured pairs.
