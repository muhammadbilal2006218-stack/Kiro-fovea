# Fovea: Real-Time Gaze Forensics for Interview Integrity

Fovea watches eye movement and blinks during a live video interview, and optionally speech. It flags two patterns and produces a forensic PDF dossier:

- **AI DETECTED**: gaze behavior consistent with reading from a hidden script.
- **FALSE**: a stress or inconsistency indicator that coincides with visual signals.

Video is analyzed in the browser. There is no backend, no upload and no API key. The face model and its WASM files are served from the same origin as the app. Speech analysis is optional and off by default, and has its own privacy caveat (see [Privacy and network](#privacy-and-network)).

Built for the Kiroween Hackathon, exclusively in Kiro IDE.

> **Responsible use.** Fovea reports probabilistic behavioral indicators, not proof of deception or cheating. Neurodivergence, vision impairment, camera position, lighting and cultural differences in eye contact all change the results. It supports a human reviewer and never replaces one. Every participant must be informed of and agree to monitoring. The setup screen requires a consent confirmation, and the PDF repeats the disclaimer. Fovea gives no single score or verdict for a person.

## Quick start

Requires Node.js 18 or newer and Chrome or Edge on desktop.

```bash
npm install
npm run dev
```

Open the printed URL. On the landing page choose **Try demo mode**, tick the consent box on the setup screen, and press **Start demo**. The demo needs no camera or microphone and runs the whole flow in about 60 seconds. See [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

For the live paths, choose **Local webcam** or **Zoom / Teams capture** (share a window or a tab) on the setup screen.

Other commands:

| Command | What it does |
|---|---|
| `npm test` | Runs the Vitest suite (94 tests at the time of writing). |
| `npm run lint` | Type-checks with `tsc --noEmit`. |
| `npm run check:network` | Fails if `fetch`, `XMLHttpRequest`, `WebSocket`, `sendBeacon` or `EventSource` appear in `src/` outside the model loader. |
| `npm run check:tokens` | Fails if a raw hex color appears outside `src/theme/tokens.ts`. |
| `npm run build` | Type-checks and builds to `dist/`. |

## Using the app

The app has four screens, switched by state (there is no router):

1. **Landing.** What Fovea does, the "indicators, not proof" notice and the privacy summary. If a session from before a page reload is stored on the device, it offers to review it.
2. **Setup.**
   - Choose the source: local webcam, Zoom / Teams capture, or demo mode. A "Check camera" button asks for camera access, then releases the camera and shows camera names and permission state.
   - Decide on **speech analysis**. It is an unchecked checkbox, off by default.
   - Tick the **consent** box (all participants informed and in agreement). Start stays disabled until it is ticked.
3. **Calibration.** About 10 seconds with a progress ring. Fovea records this person's own blink rate and gaze spread, and produces no scores or alerts until it finishes. It then moves to the dashboard on its own. Every source start re-runs calibration, including switching camera mid-session.
4. **Dashboard.** Controls, a session timer and live panels:
   - **Start**: restart capture after a lost signal or a failed start (re-runs calibration).
   - **Pause / Resume**: stops analysis and speech recognition but keeps the camera and the baseline, so resuming needs no recalibration. Resuming clears the live signal state (not the session record), so data from before the break cannot raise an alert. The camera stays on while paused. Not available in demo mode.
   - **End session + report**: stops capture, releases the camera and builds the PDF.
   - Panels: confidence gauge, iris scope, alerts, event timeline, gaze trace, blink statistics, telemetry, transcript and the collapsible **Why?** table.

Keys on the dashboard: **1** and **2** force a manual AI DETECTED or FALSE scenario, **D** opens debug tuning, **M** mutes. Forced scenarios still go through the 75% gate. The single-key shortcuts can be switched off with the checkbox in the footer. In capture mode you can click a face in the video to lock tracking onto it, or use the **Lock next face** and **Release lock** buttons.

## What it does

**Capture.** Webcam via `getUserMedia`, or a window or tab via `getDisplayMedia`. Permission denial, stream end and device switching each show an in-theme message, and so does a shared screen without audio when speech analysis is on. Analysis runs on a `requestAnimationFrame` loop at 30 FPS and drops to 15 FPS when frames take too long. In capture mode the largest face is tracked, and you can click a face to lock onto it.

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
| Contradiction | A new claim conflicts with an earlier one (numbers, years, "I have / never"). Both quotes are shown side by side. Needs speech analysis. |
| Speech latency | A long pause before answering, relative to speaking pace. Needs speech analysis. |

AI DETECTED needs the combined reading score to stay high for 4 continuous seconds. FALSE needs a contradiction or stress cluster together with at least one visual signal. With speech off, the two speech signals are disabled (the Why? panel says so) and FALSE can only come from visual stress signals, such as darting together with a blink spike.

**Confidence.** The signals fuse into a 0-100 confidence, smoothed with an exponential filter (alpha 0.2). Bands are Green 0-39 (Normal), Yellow 40-69 (Suspicious) and Red 70-100 (Alert). A snapshot and alert fire only when smoothed confidence is strictly above 75, at least two independent signal categories agree (including a visual one), and 10 seconds have passed since the last one. One function, `shouldSnapshot` in `src/fusion/alertGate.ts`, makes that decision. The **Why?** panel shows each signal's points. All weights and thresholds live in `src/fusion/config.ts`, and pressing **D** opens sliders to tune them live. The gauge describes the current moment. It is not a rating of the person.

**Evidence and report.** Each alert saves an annotated frame (red iris rings and gaze vectors, timestamp, confidence), the contributing signals, a transcript excerpt and plain-English reasons. Data is kept in memory and IndexedDB on your device. At most 50 images are kept. **End session + report** builds a PDF with jsPDF:

- a cover with case ID, date, duration and source,
- a **session observation summary**: the number of flagged moments, time spent in each confidence band, and the signals involved. It deliberately gives no single score, grade or verdict,
- a confidence timeline with flagged moments marked,
- one page per event with the annotated photo, exact confidence, time, signals and a plain-English reason,
- a methodology and limitations page.

It is designed to work offline once the report code has loaded (not yet verified in a browser), which happens in the background as soon as a session begins (see Limitations). **Wipe session data** clears memory and IndexedDB, and returns to setup with consent and the speech choice reset.

**Demo mode and sound.** Demo Mode replays a scripted scenario through the real detectors, fusion and alert gate. Everything it shows is labeled as simulated. Alert sounds come from the Web Audio API with no asset files, a mute button (**M**) and unlock on the first click or key press.

## How Kiro built this

The project was built in Kiro IDE spec-first. The steering files and specs were written before any code, and the code and tests were then written against them.

### Specs (`.kiro/specs/<feature>/{requirements,design,tasks}.md`)

Seven feature specs, each with EARS-style acceptance criteria, a design and a task list, plus a contract spec for the UI. The task lists are ticked off as work completed. Items that are not fully verified are left unchecked with a note.

| Spec | What it did |
|---|---|
| `capture` | Defined source handling, error states, the 30 to 15 FPS rule (33 ms and 20 ms hysteresis) and face locking. Became `src/capture`, with pure `fpsGovernor.ts` and `faceSelect.ts` tests. |
| `tracking` | Defined the features, the 10 s baseline and "no scores while calibrating". Became `src/tracking`. |
| `detection-engine` | Defined each signal, the 4 s sustain rule, the FALSE coincidence rule and degraded speech modes. Became `src/detectors` and `src/speech`. |
| `confidence-gauge` | Defined fusion, smoothing, bands, the strict 75% gate, the 10 s cooldown and the Why? and debug panels. Became `src/fusion` and the gauge UI. |
| `evidence-capture` | Defined the event record, the 50-image cap (drop the lowest-confidence oldest image) and wipe. Became `src/evidence`. |
| `pdf-report` | Defined the page list, the session observation summary (counts, time in each band, signals involved, no single score) and the empty-session case. Became `src/report`. It originally specified a Candidate Trust Score, which was replaced, and the spec now says so. |
| `ui-theme` | Defined tokens, CRT effects, the stamp, reduced motion, the four screens (with consent on the Setup screen), the dashboard, demo mode, audio and accessibility. Became `src/ui`, `src/demo` and `src/audio`. |
| `frontend-contract` | Lists the data the UI reads from the tracking and fusion code, field by field, and what the UI does to those objects, so the computer vision side can see what it must keep working. |

The criteria map to tests. For example, "no snapshot below 75%" is tested at 74.99 and 75.01 in `src/fusion/fusion.test.ts`, and a four-seed run checks that every alert is above 75% and at least 10 s apart. The demo timing is tested in `src/demo/demo.test.ts`.

### Steering (`.kiro/steering/`)

| File | What it did |
|---|---|
| `product.md` | Set the ethics framing (consent, disclaimer, wipe, personal baselines) that appears in the UI and the PDF. |
| `tech.md` | Fixed the stack, the performance budget and the network policy, which became `scripts/check-no-network.mjs`. |
| `structure.md` | Fixed the folder layout and dependency direction (`detectors` imports nothing from other folders). |
| `style.md` | Defined the Voight-Kampff tokens, fonts, effects and copy tone, including how to word opt-in speech, simulated data and the "no verdict number" rule. Its token table is mirrored in `src/theme/tokens.ts` and enforced by `scripts/check-tokens.mjs`. |

### Hooks

| Hook | Trigger | Action |
|---|---|---|
| `.kiro/hooks/detector-tests.json` (`detector-tests-on-save`) | `PostFileSave` in `src/detectors`, `src/fusion` or `src/tracking` | `npm test` |
| `.kiro/hooks/ui-style-check.json` (`ui-typecheck-on-save`, `ui-color-tokens-on-save`) | `PostFileSave` in `src/ui`, `src/App.tsx`, `src/theme`, CSS, `tailwind.config.ts` or `index.html` | `npm run lint`, and `npm run check:tokens` as a second hook (two hooks, so no shell-specific `&&`) |
| `.kiro/hooks/no-network-guard.json` (`no-network-guard-on-save`) | `PostFileSave` of any `src/**/*.ts(x)` | `npm run check:network` |
| `.githooks/pre-commit` (git) | Commit | Runs both guard scripts |

The hooks use the Kiro v1 hook schema (`.kiro/hooks/<id>.json` with `version`, `trigger`, `matcher` and `action`), as described in the [Kiro hooks docs](https://kiro.dev/docs/hooks/). An earlier version of this repo used the older `.kiro.hook` format (`when` and `then`). The docs call that format legacy, and an independent reference reports legacy files as never executing on current builds, so the hooks were converted and the old files removed.

What is confirmed and what is not:

- **Confirmed:** the files are valid JSON in the documented v1 schema with the required fields, and their `matcher` regexes match both Windows and POSIX paths for the intended files (checked with a one-off script).
- **Not confirmed:** that Kiro lists and runs them in this workspace. Also unclear is whether `PostFileSave` fires for your own saves in the editor or only for files the agent saves (the docs say "by the agent"). Kiro must be opened on the repo folder (the one with `package.json`) for the hooks to be found and `npm` to run in the right place. See [docs/VERIFICATION.md](docs/VERIFICATION.md), section 10.

Kiro hooks have no commit trigger, so the commit-time check is a git hook. Enable it once per clone with `git config core.hooksPath .githooks`.

## Project layout

```
.kiro/{specs,steering,hooks}
public/models/        face_landmarker.task and WASM (same origin, no CDN)
scripts/              check-no-network.mjs, check-tokens.mjs
docs/                 DEMO_SCRIPT.md, VIDEO_OUTLINE.md, VERIFICATION.md
src/
  capture/            sources, frame loop, FPS governor, face select, compatibility
  tracking/           model loader, features, blink, saccades, baseline, overlay, tracker
  detectors/          pure detector functions and their tests
  fusion/             config, fusion math, alert gate, engine
  speech/             SpeechRecognition wrapper
  evidence/           annotation, store (memory + IndexedDB), cap, explanations, audit log, integrity hashing
  report/             observation summary, timeline chart, PDF builder
  demo/               scripted scenario, player, synthetic landmarks
  audio/              Web Audio alert sounds
  ui/                 screens (landing, setup, calibration), dashboard panels, contract.ts (shared types)
  theme/tokens.ts     color tokens (single source for Tailwind and canvas)
```

## Privacy and network

- **Video and eye tracking stay in the browser.** Video frames, photos, the timeline and reports stay on the device. Session data lives in IndexedDB until you wipe it.
- **The model loads from the same origin.** The model and WASM come from `public/models`. `npm run check:network` blocks network APIs in `src/` outside `src/tracking/modelLoader.ts`.
- **Speech analysis is optional and off by default.** It is an unchecked checkbox on the setup screen, chosen per session. It is held in memory only (never saved), is locked once a session starts, and is reset to off when you wipe the session.
  - **When it is off:** Fovea never creates a speech recognizer and never asks for the microphone (the webcam is requested for video only). The app runs on visual signals alone and shows "SPEECH: OFF (VISUAL SIGNALS ONLY)". The two speech signals are shown as disabled.
  - **When it is on:** Chrome and Edge send microphone audio to their own speech service for transcription. Fovea does not control that service. This is the one place audio leaves the device, and the app shows a privacy note while it is listening. Pausing the session stops recognition.
  - **Demo mode never uses the microphone**, whatever the checkbox says.
- **Integrity record and audit log (local only).** Each session keeps an audit log (no personal data, at most 500 entries) in memory and in the same IndexedDB. Each stored image is hashed with SHA-256 (Web Crypto). Events and image hashes are chained, and the last value is the "session record hash" shown on the last PDF page. After the PDF is built, its own SHA-256 is shown in the preview and can be saved in an audit file (JSON). The hash is never written into the PDF. "Re-check stored evidence" compares this device's stored data with this device's record. Wiping session data removes the log, chain and hashes, but not an audit file you already downloaded.
- **Camera and microphone permission** are requested by the browser. The setup screen shows their state.
- **Screen capture and audio.** Zoom / Teams capture asks the browser for video only (`getDisplayMedia` with `audio: false`). The shared tab's audio is requested only when speech analysis is switched on, and even then Fovea does not analyze or record it: the video element is muted and the app only checks whether an audio track exists, to show the "NO TAB AUDIO" note. That request is not the microphone. With speech off, no "NO TAB AUDIO" note is shown, because no audio was requested.
- **A quiet Network tab is not proof about speech.** After the model loads, Fovea itself should make no requests, and that has not been checked in a real browser yet. With speech on, the audio transfer is made by the browser's speech service and may not appear as ordinary requests in the page's Network tab, so do not use a quiet tab to claim that no audio leaves the device.

## Accessibility

What is in place. It has been checked by type-check, build and a contrast calculation only. It has **not** been tested with a screen reader or an automated audit such as axe or Lighthouse.

- **Keyboard.**
  - Every control is a native button, link, checkbox, radio or select.
  - Changing screens moves focus to the new screen's heading and updates the page title. A "Skip to live panels" link appears when focused.
  - The report preview closes on Escape, keeps Tab inside, makes the rest of the page inert, and returns focus when closed.
  - The debug panel (D) takes focus and gives it back, and Escape closes it. The wipe confirmation closes on Escape.
  - Face lock works from the keyboard ("Lock next face", "Release lock") as well as by clicking the video.
- **Single-key shortcuts** (1, 2, D, M) can be switched off from the footer (WCAG 2.1.4). They are ignored while you type in a field or a select.
- **Announcements.**
  - New alerts are announced assertively. The inconsistency box is also an alert.
  - Calibration complete, pause and resume, and confidence band changes are announced politely. A band change is announced only after it has held for 1.5 s, so the screen reader is not flooded.
  - The progress ring and meters expose their values. The event timeline has a text list of the same flagged moments. The gaze trace has a one-line text summary only.
- **Contrast.** Computed on the token colors with a one-off script (not kept in the repo). All text pairs pass WCAG AA (4.5:1) on flat backgrounds:

  | Text on `panel` | Ratio |
  |---|---|
  | `ink` (body) | 15.9 (16.8 on `void`) |
  | `ink` at 80% (secondary) | 10.3 |
  | `ink` at 60% (interim transcript) | 6.2 |
  | `phosphor` | 14.0 |
  | `amber` | 10.6 |
  | `crimson` | 4.94 (close to the limit) |
  | `phosphor-dim` | 4.52 (now used for lines and borders only, not text) |
  | `void` on `phosphor` (pressed and hover buttons) | 14.8 |
  | `void` on `crimson` (alert button hover) | 5.2 |

  The CRT overlay darkens text near the screen edges, so real contrast there is lower than these numbers. This was not measured. To limit it, the vignette now starts at 70% and reaches 50% black only at the extreme corners, and the scanlines are lighter. Both can be turned off with the "CRT effects" checkbox in the footer, and they switch off automatically for `prefers-contrast: more`.
- **Reduced motion** (`prefers-reduced-motion`): no flicker, no glitch (the stamp appears static), no radar sweep, no pupil or progress-ring transitions, and the gaze trace redraws every 2 seconds instead of scrolling. The timeline chart redraws once a second, which is not animation.

Not done: no screen reader pass, no automated audit, the PDF itself is not tagged for accessibility, and the PDF viewer inside the preview is outside the focus trap (use **Download PDF**). Text drawn over live video, such as the PAUSED overlay, depends on the video behind it.

## Acceptance status

The manual steps that would verify each row are in [docs/VERIFICATION.md](docs/VERIFICATION.md). None of them has been run yet.

| Criterion | Status |
|---|---|
| Webcam and Zoom/Teams capture work end to end | Implemented. Not tested on real hardware or a real Zoom or Teams window. |
| Reading a paragraph off a second monitor triggers AI DETECTED in about 10 s | Passes on synthetic gaze data (about 10 s after reading starts). Not tested on a real person. |
| A scripted contradiction plus gaze darting triggers FALSE | Passes on synthetic data and in Demo Mode. Live, the contradiction part needs speech analysis to be switched on. |
| No snapshot below 75% smoothed confidence | Enforced in one function and covered by unit and invariant tests. |
| The PDF contains a timeline, annotated photos with exact %, and plain-English reasons | Verified by tests of the PDF builder in Node. Not yet opened in a browser. Offline generation works once the PDF code has loaded, which the app starts when a session begins (see Limitations). The original criterion also listed a trust score. That was deliberately replaced by a session observation summary (counts, time in each band, signals involved), so no single score is shown. |
| No network requests after the model files load (speech off) | Holds only with speech analysis off. The static guard passes, but this has not been checked in the browser Network tab. With speech analysis on, the browser's own speech service receives microphone audio. |

## Limitations

- Thresholds are tuned on synthetic gaze data. Expect to adjust them with the **D** panel on real faces.
- All analysis runs on the main thread. There is no worker, and the offscreen frame is a detached canvas, not `OffscreenCanvas`.
- Contradiction detection is keyword based and can miss context or flag harmless corrections.
- Speech recognition hears only the microphone. In Zoom/Teams mode the remote speaker is transcribed only if their audio reaches the microphone, for example through speakers.
- Chrome shares audio only when a tab is shared. Window sharing has no audio, and with speech analysis on the app says so.
- Pause keeps the camera on. Resuming clears the live engine state and the recent sample buffer, so claim history (for contradictions) and the alert cooldown restart after a pause. Pause is not available in demo mode.
- **Offline PDF works only if the report code was downloaded first.** The PDF code is a separate file. The app starts downloading it in the background as soon as a session begins (when calibration starts, never on the Landing or Setup screens) and again when the browser comes back online. After that, ending a session needs no network. If a session was started with no network at all and the code never loaded, ending the session shows "REPORT BUILDER NOT LOADED" with a **Try again** button. Nothing is stopped or lost in that case: the live session stays as it was. This has not been tried in a browser. Steps to check it are in docs/VERIFICATION.md, section 5.
- **The integrity record is tamper-evident on this device only.** It is not a signature, not proof of authenticity and not a legal chain of custody. It is generated on this device, so anyone with access to the device could regenerate it. It helps a reviewer notice if stored events or images changed after the session. If the browser has no `crypto.subtle`, the app shows "hash unavailable in this browser" and carries on without hashes. After a page reload, the baseline values and the speech setting are shown as not recorded or unknown. The "dropped by cap" count comes from the audit log and can be low if the log was trimmed.
- Tested against Chrome and Edge desktop only. Other browsers get a compatibility notice.
- The first-load budget (under 3 s) has **not been measured in a browser**. From the production build output:
  - **First page load:** about 133.5 kB transferred (JS 80.6 kB gzipped, CSS 4.4 kB gzipped, three font files 48 kB). The built `index.html` references only the main script and stylesheet, and the main script reaches the PDF code and MediaPipe only through dynamic imports.
  - **Lazy-loaded, not part of it:** MediaPipe (41 kB gzipped) loads when you press Start. The PDF code (122 kB gzipped plus its optional chunks) is fetched in the background when calibration starts, so it is ready before you end the session.
  - **Model files:** the face model and WASM are about 15 MB uncompressed (3.7 MB model plus an 11 MB WASM file) and also load at Start. So time to first tracking depends on the connection and on whether the host compresses WASM.
  - **To measure it:** run `npm run build && npm run preview`, then use DevTools Lighthouse or Performance with network throttling.
- The UI screens have type-check and build coverage only. There are no component or end-to-end tests, and nothing has been run in a real browser.

## License

See [LICENSE](LICENSE).
