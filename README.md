# Fovea: Real-Time Gaze Forensics for Interview Integrity

Fovea watches eye movement, blinks and speech during a live video interview. It flags two patterns and produces a forensic PDF dossier:

- **AI DETECTED**: gaze behavior consistent with reading from a hidden script.
- **FALSE**: a stress or inconsistency indicator that coincides with visual signals.

Video is analyzed in the browser. There is no backend, no upload and no API key. The face model and its WASM files are served from the same origin as the app.

Built for the Kiroween Hackathon, exclusively in Kiro IDE.

> **Responsible use.** Fovea reports probabilistic behavioral indicators, not proof of deception or cheating. Neurodivergence, vision impairment, camera position, lighting and cultural differences in eye contact all change the results. It supports a human reviewer and never replaces one. Every participant must be informed of and agree to monitoring. The app shows a consent screen first, and the PDF repeats the disclaimer.

## Quick start

Requires Node.js 18 or newer and Chrome or Edge on desktop.

```bash
npm install
npm run dev
```

Open the printed URL, accept the consent screen, then press **Demo mode**. The demo needs no camera or microphone and runs the whole flow in about 60 seconds. See [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

For the live paths, choose **Local webcam** or **Zoom / Teams capture** (share a window or a tab).

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Runs the Vitest suite (90 tests). |
| `npm run lint` | Type-checks with `tsc --noEmit`. |
| `npm run check:network` | Fails if `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or `EventSource` appear in `src/` outside the model loader. |
| `npm run check:tokens` | Fails if a raw hex color appears outside `src/theme/tokens.ts`. |
| `npm run build` | Type-checks and builds to `dist/`. |

## What it does

**Capture.** Webcam via `getUserMedia`, or a window or tab via `getDisplayMedia`. Permission denial, stream end, device switching and missing tab audio each show an in-theme message. Analysis runs on a `requestAnimationFrame` loop at 30 FPS and drops to 15 FPS when frames take too long. In capture mode the largest face is tracked, and you can click a face to lock onto it.

**Tracking.** MediaPipe FaceLandmarker with iris landmarks, blendshapes and the transformation matrix, using the GPU delegate and falling back to CPU. Per frame it computes eye aspect ratio (blinks), iris position inside the eye, head yaw and pitch, and a combined gaze angle. The first 10 seconds calibrate a personal baseline, and every threshold after that is relative to it.

**Detection.**

| Signal | Meaning |
|---|---|
| Line-reading rhythm | Slow left-to-right drifts, each ended by a fast return sweep, inside a sliding 8 s window. |
| Off-camera fixation | Gaze held away from the screen for more than 2.5 s in one region. |
| Eye-contact drop | Less time on screen than this person's own baseline. |
| Sweep regularity | Return sweeps spaced very evenly. |
| Gaze darting | Fast jumps without a reading rhythm. |
| Blink spike | Blink rate more than 2 standard deviations above baseline. |
| Contradiction | A new claim conflicts with an earlier one (numbers, years, "I have / never"). Both quotes are shown side by side. |
| Speech latency | A long pause before answering, relative to speaking pace. |

AI DETECTED needs the combined reading score to stay high for 4 continuous seconds. FALSE needs a contradiction or stress cluster together with at least one visual signal.

**Confidence.** The signals fuse into a 0-100 confidence, smoothed with an exponential filter (alpha 0.2). Bands are Green 0-39 (Normal), Yellow 40-69 (Suspicious) and Red 70-100 (Alert). A snapshot and alert fire only when smoothed confidence is strictly above 75, at least two independent signal categories agree (including a visual one), and 10 seconds have passed since the last one. One function, `shouldSnapshot` in `src/fusion/alertGate.ts`, makes that decision. A collapsible **Why?** panel shows each signal's points. All weights and thresholds live in `src/fusion/config.ts`, and pressing **D** opens sliders to tune them live.

**Evidence and report.** Each alert saves an annotated frame (red iris rings and gaze vectors, timestamp, confidence), the contributing signals, a transcript excerpt and plain-English reasons. Data is kept in memory and IndexedDB on your device. At most 50 images are kept. **End session + report** builds a PDF with jsPDF: cover, trust score with its formula, confidence timeline, one page per event, and methodology and limitations. It works offline. **Wipe session data** clears memory and IndexedDB.

**Demo mode and sound.** Demo Mode replays a scripted scenario through the real detectors, fusion and alert gate. Alert sounds come from the Web Audio API with no asset files, a mute button (**M**) and unlock on the first click or key press. Keys **1** and **2** force a manual AI DETECTED or FALSE scenario for emergencies. Forced scenarios still go through the 75% gate.

## How Kiro built this

The project was built in Kiro IDE spec-first. The steering files and specs were written before any code, and the code and tests were then written against them.

### Specs (`.kiro/specs/<feature>/{requirements,design,tasks}.md`)

Seven features, each with EARS-style acceptance criteria, a design and a task list. The task lists are ticked off as work completed. Items that are not fully verified are left unchecked with a note.

| Spec | What it did |
|---|---|
| `capture` | Defined source handling, error states, the 30 to 15 FPS rule (33 ms and 20 ms hysteresis) and face locking. Became `src/capture`, with pure `fpsGovernor.ts` and `faceSelect.ts` tests. |
| `tracking` | Defined the features, the 10 s baseline and "no scores while calibrating". Became `src/tracking`. |
| `detection-engine` | Defined each signal, the 4 s sustain rule, the FALSE coincidence rule and degraded speech modes. Became `src/detectors` and `src/speech`. |
| `confidence-gauge` | Defined fusion, smoothing, bands, the strict 75% gate, the 10 s cooldown and the Why? and debug panels. Became `src/fusion` and the gauge UI. |
| `evidence-capture` | Defined the event record, the 50-image cap (drop the lowest-confidence oldest image) and wipe. Became `src/evidence`. |
| `pdf-report` | Defined the page list, the trust-score formula and the empty-session case. Became `src/report`. |
| `ui-theme` | Defined tokens, CRT effects, the stamp, reduced motion, consent, demo mode and audio. Became `src/ui`, `src/demo` and `src/audio`. |

The criteria map to tests. For example, "no snapshot below 75%" is tested at 74.99 and 75.01 in `src/fusion/fusion.test.ts`, and a four-seed run checks that every alert is above 75% and at least 10 s apart. The demo timing is tested in `src/demo/demo.test.ts`.

### Steering (`.kiro/steering/`)

| File | What it did |
|---|---|
| `product.md` | Set the ethics framing (consent, disclaimer, wipe, personal baselines) that appears in the UI and the PDF. |
| `tech.md` | Fixed the stack, the performance budget and the network policy, which became `scripts/check-no-network.mjs`. |
| `structure.md` | Fixed the folder layout and dependency direction (`detectors` imports nothing from other folders). |
| `style.md` | Defined the Voight-Kampff tokens, fonts, effects and copy tone. Its token table is mirrored in `src/theme/tokens.ts` and enforced by `scripts/check-tokens.mjs`. |

### Hooks

| Hook | Trigger | Action |
|---|---|---|
| `.kiro/hooks/detector-tests.kiro.hook` | Save in `src/detectors`, `src/fusion` or `src/tracking` | `npm test` |
| `.kiro/hooks/ui-style-check.kiro.hook` | Save in `src/ui`, `src/App.tsx`, CSS, `tailwind.config.ts` or `index.html` | `npm run lint && npm run check:tokens` |
| `.kiro/hooks/no-network-guard.kiro.hook` | Save any `src/**/*.ts(x)` | `npm run check:network` |
| `.githooks/pre-commit` (git) | Commit | Runs both guard scripts |

Kiro hooks have no commit trigger, so the commit-time check is a git hook. Enable it once per clone with `git config core.hooksPath .githooks`. The `.kiro.hook` files were written by hand. If Kiro does not list them in its Agent Hooks panel, recreate them there with the same patterns and commands.

## Project layout

```
.kiro/{specs,steering,hooks}
public/models/        face_landmarker.task and WASM (same origin, no CDN)
scripts/              check-no-network.mjs, check-tokens.mjs
docs/                 DEMO_SCRIPT.md, VIDEO_OUTLINE.md
src/
  capture/            sources, frame loop, FPS governor, face select, compatibility
  tracking/           model loader, features, blink, saccades, baseline, overlay, tracker
  detectors/          pure detector functions and their tests
  fusion/             config, fusion math, alert gate, engine
  speech/             SpeechRecognition wrapper
  evidence/           annotation, store (memory + IndexedDB), cap, explanations
  report/             trust score, timeline chart, PDF builder
  demo/               scripted scenario, player, synthetic landmarks
  audio/              Web Audio alert sounds
  ui/                 React components
  theme/tokens.ts     color tokens (single source for Tailwind and canvas)
```

## Privacy and network

- Video frames, photos, the timeline and reports stay on the device. Session data lives in IndexedDB until you wipe it.
- The model and WASM load from `public/models`. `npm run check:network` blocks network APIs in `src/` outside `src/tracking/modelLoader.ts`.
- **Speech is the exception.** Chrome and Edge transcribe speech by sending microphone audio to their own speech service. Fovea shows a privacy note while transcription runs. If that is not acceptable, deny the microphone: Fovea then runs on visual signals only and says so. Demo Mode uses no microphone.
- The check that matters for a demo is the browser Network tab: after the model loads, it should show no requests from Fovea. This has not been checked in a real browser yet.

## Acceptance status

| Criterion | Status |
|---|---|
| Webcam and Zoom/Teams capture work end to end | Implemented. Not tested on real hardware or a real Zoom or Teams window. |
| Reading a paragraph off a second monitor triggers AI DETECTED in about 10 s | Passes on synthetic gaze data (about 10 s after reading starts). Not tested on a real person. |
| A scripted contradiction plus gaze darting triggers FALSE | Passes on synthetic data and in Demo Mode. |
| No snapshot below 75% smoothed confidence | Enforced in one function and covered by unit and invariant tests. |
| PDF has trust score, timeline, annotated photos with exact %, and plain-English reasons | Verified by tests of the PDF builder in Node. Not yet opened in a browser. |
| Zero outbound requests after the model loads | Static guard passes. Not checked in the browser Network tab. Chrome speech recognition is an online service. |

## Limitations

- Thresholds are tuned on synthetic gaze data. Expect to adjust them with the **D** panel on real faces.
- All analysis runs on the main thread. There is no worker, and the offscreen frame is a detached canvas, not `OffscreenCanvas`.
- Contradiction detection is keyword based and can miss context or flag harmless corrections.
- Speech recognition hears only the microphone. In Zoom/Teams mode the remote speaker is transcribed only if their audio reaches the microphone, for example through speakers.
- Chrome shares audio only when a tab is shared. Window sharing has no audio, and the app says so.
- Tested against Chrome and Edge desktop only. Other browsers get a compatibility notice.
- The first-load budget (under 3 s) has not been measured. The model and the PDF code are lazy-loaded, and the initial JS bundle is about 73 kB gzipped.

## License

See [LICENSE](LICENSE).
