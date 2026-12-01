# Manual verification checklist

**Status: nothing in this file has been run.** Every box is unchecked on purpose. Tick a box only when you have done the step yourself and seen the expected result. If a step fails, leave it unchecked and write what happened in the results log at the end.

These steps cover what unit tests and the build cannot: a real browser, a real camera, real files, a screen reader and Kiro itself. The README's "Acceptance status" table says which claims are still waiting on this list.

## 0. Before you start

Record the environment when you run the list:

| Item | Value |
|---|---|
| Date and tester | |
| Git commit (`git rev-parse --short HEAD`) | |
| OS | |
| Browser and version (Chrome or Edge, desktop) | |
| Camera (model) | |
| Screen reader and version (section 9) | |
| Kiro version (section 10) | |

Setup:

1. Node.js 18 or newer must be on the PATH of the terminal you use (`node -v`, `npm -v`).
2. `npm install`.
3. For sections 3 to 5 use a production build, because it is closest to what people will run: `npm run build`, then `npm run preview`. Open the printed address (normally `http://localhost:4173`).
4. For everything else, `npm run dev` is fine.
5. Use a fresh browser profile or a private window, so cached files and stored sessions do not hide problems. Keep DevTools open.

## 1. Automated baseline

Run from the repo root. These do not need a browser.

- [ ] `npm run lint` finishes with no errors.
- [ ] `npm run check:network` prints `check-no-network: OK (no network APIs outside the model loader)`.
- [ ] `npm run check:tokens` prints `check-tokens: OK (no raw hex outside the token file)`.
- [ ] `npm test` passes every test file (94 tests at the time of writing).
- [ ] `npm run build` succeeds. Note the size of the main JS file in the output (about 80 kB gzipped at the last build).

## 2. Demo Mode end to end

Goal: the whole flow in under 90 seconds with no camera or microphone. Times are measured from pressing **Start demo**. They come from running the scenario through the real detectors in Node, so allow about 3 seconds either way in a browser.

Start

- [ ] Open the page. The landing page shows FOVEA and the sections WHAT IT DOES, INDICATORS, NOT PROOF and PRIVACY.
- [ ] Press **Try demo mode**. The setup screen opens with **Demo mode** selected and a "SIMULATED SUBJECT" note.
- [ ] With the consent box **unticked**, **Start demo** is disabled and a message beside it asks you to confirm consent.
- [ ] The speech checkbox is greyed out and says it is not used in demo mode.
- [ ] Tick the consent box. **Start demo** becomes enabled. Press it.

Calibration screen (0 to 10 s)

- [ ] The heading reads CALIBRATING BASELINE. A progress ring fills from 0% to 100% over about 10 seconds. A "SIMULATED SUBJECT" label is visible. The video area shows a stylized face with the text "SIMULATED SUBJECT (DEMO MODE)".
- [ ] No gauge, no alerts and no scores appear during this time.
- [ ] At about 10 seconds the dashboard appears on its own. The session timer reads about T+00:10 and its badge reads DEMO (SIMULATED).

Dashboard and alerts

- [ ] Transcript shows "DEMO TRANSCRIPT (SCRIPTED, NO MICROPHONE)" and, at about 12 s, the line "I have 5 years of experience with Python."
- [ ] The gauge goes yellow (SUSPICIOUS) at about 20 s, then red (ALERT) at about 23 s.
- [ ] At about 26 s the **AI DETECTED** stamp plays (about 0.6 s of glitch) with an alert sound. The alerts panel reads about "AI DETECTED at 89%. Gaze pattern is consistent with reading from a script." A red mark numbered 1 appears on the event timeline and the list under it shows "1. T+00:26 AI DETECTED" with a confidence near 89%.
- [ ] Open **Why?**. The rows add up to the raw confidence. The Contradiction and Latency rows show points and are not marked "disabled" (the demo has a scripted transcript).
- [ ] The gauge falls back through yellow to green between about 30 s and 36 s.
- [ ] At about 39 s the transcript shows "I have 8 years of experience with Python." and a red INCONSISTENCY INDICATOR box shows the two quotes side by side.
- [ ] At about 40 s the **FALSE** stamp plays with sound, at about 82%. Mark 2 appears on the timeline.
- [ ] Exactly two alerts appear in total (one AI DETECTED, one FALSE).
- [ ] The event timeline and the blink statistics carry a "SIMULATED" label.
- [ ] **Pause** is disabled, and the text "Pause is not available in demo mode." is visible.

Report (at about 60 s)

- [ ] The report preview opens by itself, with Download PDF and Close buttons.
- [ ] The PDF has 6 pages: cover, session observation summary, timeline, two event pages, methodology and limitations.
- [ ] Cover: source "Demo scenario (simulated data)", flagged events 2, and the degraded modes include "Simulated data: no camera or microphone was used".
- [ ] Page 2 is titled SESSION OBSERVATION SUMMARY and says "2 flagged moments in this session.", "AI DETECTED: 1" and "FALSE: 1". It shows a stacked colored bar and a duration and percentage for each of Normal, Suspicious and Alert (roughly 18 s, 15 s and 17 s, about 50 s observed of a session of about 60 s). It lists the signals involved (for example Reading pattern, Gaze darting and Contradiction), and says it is "not a score, a ranking or a verdict".
- [ ] Page 3 shows the confidence timeline with marks 1 and 2 and the list of flagged moments.
- [ ] Each event page shows a photo (the stylized face with red iris rings), the exact confidence to one decimal, the time, the signals and plain-English reasons. Event 2 quotes both conflicting sentences.
- [ ] The last page has the methodology, limitations and the disclaimer ("not proof of deception or cheating", "never replace one").
- [ ] Search the PDF for "trust" (Ctrl+F in the viewer): there are no matches. No page shows a single score, grade or rating for the person.
- [ ] No text overflows a page edge or runs under another element on any page.
- [ ] **Download PDF** saves a file named `fovea-FOV-<date>-<code>.pdf` that opens in a separate PDF viewer.

After

- [ ] Close the preview. Press **Wipe session data**, then **Confirm wipe**. You return to the setup screen with consent unticked and speech unticked.
- [ ] Start the demo again and press **Cancel** during calibration: you return to setup with consent still ticked, and no stored session is left.
- [ ] Start the demo again and press **Exit demo** on the dashboard: you return to setup and nothing is stored.

## 3. Network tab with speech off

Use the production preview (section 0, step 3). Speech stays unticked throughout.

1. In DevTools, open Network. Tick **Preserve log** and **Disable cache**. Clear the log. Reload.
2. Right-click the column header and turn on **Domain**.

Checks:

- [ ] After the reload, every request is to the same host and port as the page (the HTML, one JS file, one CSS file, and font files).
- [ ] Moving from Landing to Setup adds no requests.
- [ ] On Setup, **Check camera** (allow it) adds no requests, the camera light turns on and off again, and there is **no microphone prompt**.
- [ ] Choose **Local webcam**, tick consent, press **Start calibration**. New requests appear, all same-origin: a `vision_bundle-*.js` file, `/models/wasm/vision_wasm_internal.js`, `/models/wasm/vision_wasm_internal.wasm`, `/models/face_landmarker.task`, and a `buildReport-*.js` file (the PDF code, preloaded as calibration starts).
- [ ] There is still no microphone prompt. The dashboard chip says SPEECH OFF and the transcript panel says "SPEECH: OFF (VISUAL SIGNALS ONLY)".
- [ ] After calibration finishes, clear the log. Use the app for two minutes (look around, press **1** once). **No new request appears.**
- [ ] Press **End session + report**. No new request appears, because the PDF code was already preloaded when calibration started. Nothing goes to another host.
- [ ] In the Fetch/XHR, WS and Other filters, nothing points to another origin.

Record the total transfer for the first page load: ______ kB (the build output suggests about 133.5 kB).

## 4. Network tab with speech on (record only)

This step records behavior. It cannot prove that no audio leaves the device: with speech on, the browser's speech service receives microphone audio.

- [ ] On Setup, tick the speech checkbox. The microphone state line appears.
- [ ] After you start, the browser asks for the microphone. Allow it. The dashboard chip says SPEECH ON and a privacy note says Chrome/Edge send microphone audio to their own speech service.
- [ ] Say a sentence. The transcript panel shows it.
- [ ] Write down whether any request to a non-local host appears in the Network tab while you speak: ______. (Do not treat "none" as proof that audio stays on the device.)
- [ ] Deny the microphone instead. The dashboard shows an amber "NO TRANSCRIPT: VISUAL SIGNALS ONLY" with a reason, and analysis continues.

## 5. Offline PDF generation

The report builder (jsPDF) is a separate file. The app starts downloading it in the background as soon as calibration begins, never on the Landing or Setup screens, and tries again when the browser comes back online. Demo mode needs no model, so it is the easiest way to test. Use the preview build.

Part A: when the preload happens

- [ ] Open the preview build with the Network tab open and cleared. While you are on Landing and on Setup, no `buildReport-*.js` request appears.
- [ ] Choose the demo, tick consent and press **Start demo**. A same-origin `buildReport-*.js` request appears right away, as calibration starts, with no message on screen.
- [ ] Let the demo run to the end. No new request appears when the report is built.

Part B: warm offline (the normal case)

- [ ] Wipe the session. Start the demo again online and wait until the calibration screen shows. Now set throttling to **Offline**. Do not reload.
- [ ] Let the demo reach the end. The report preview opens and **Download PDF** works.

Part C: cold offline (the failure path)

- [ ] Reload the page online and stay on Setup. Set throttling to **Offline** before you press Start. Start the demo. No message appears during the demo, but the `buildReport-*.js` request in the log shows as failed.
- [ ] At about 60 s the report does not open. An alert titled REPORT BUILDER NOT LOADED appears on the dashboard. It says the PDF code could not be downloaded, that nothing is lost, and to reconnect and press Try again. The session is still on screen and **Wipe session data** is still available.
- [ ] Set throttling back to **No throttling**. A `buildReport-*.js` request starts by itself when the browser reports it is back online. Press **Try again**. The report opens, with the same content as a normal run.
- [ ] Repeat Part C with a webcam session instead of the demo (load the model while online first, then go offline before pressing **End session + report**). The same message appears, the camera stays on, and nothing is stopped. After reconnecting, **Try again** ends the session and opens the report.

## 6. Webcam calibration and a live run

Needs a webcam. Use `npm run dev` or the preview build.

Setup and permissions

- [ ] On Setup choose **Local webcam**. The camera state reads "NOT GRANTED YET" or "UNKNOWN". Press **Check camera**, allow it, and the camera list fills with names and the state reads "GRANTED".
- [ ] In the browser's site settings, block the camera, return, and press **Check camera**. A "CAMERA ACCESS DENIED" message appears and the state reads "BLOCKED". Unblock it again.
- [ ] Speech stays unticked. Tick consent. Press **Start calibration**. There is no microphone prompt.

Calibration

- [ ] "LOADING TRACKING MODEL..." shows first, then live video with the overlay.
- [ ] Cover the camera: the ring stays at 0% and an amber "NO SUBJECT" message appears. Uncover it: the ring fills in about 10 seconds. (The 10 seconds start when a face is first seen.)
- [ ] The overlay shows crosshairs on both irises, the eye contours and a gaze vector.
- [ ] The dashboard appears automatically. The timer shows about T+00:10 or more, and the badge says LIVE.

Live behavior

- [ ] Telemetry shows FPS near 30, a latency in milliseconds, and the delegate (GPU or CPU). If it falls to 15, a "LOW FRAME RATE" note appears.
- [ ] Blink statistics update as you blink. Looking well off to the side raises the off-screen dwell time.
- [ ] Put a paragraph on a second monitor off to one side and read it line by line for about 10 seconds. Record whether AI DETECTED fires and after how long: ______. (The goal was about 10 seconds. The thresholds were tuned on synthetic data, so adjust them with the **D** panel if needed.)
- [ ] **Pause**: the PAUSED overlay appears, the camera light stays on, and the timer keeps running. **Resume**: no calibration screen appears, and the gauge restarts from near zero.
- [ ] Disable or unplug the camera while running: a "SIGNAL LOST" message appears and **Start** becomes enabled. Press **Start**: calibration runs again.
- [ ] Switch camera (if you have two) from the source row: calibration runs again, and the session continues.
- [ ] **End session + report**: the camera light turns off and the PDF opens. The photos are real camera frames with red iris rings.
- [ ] Optional, needs speech ticked on Setup: say "I have 5 years of experience with Python", wait, then "I have 8 years of experience with Python" while glancing around quickly. Record whether FALSE fires and the two quotes show: ______.

## 7. Zoom / Teams tab share

Use a browser tab that shows faces on video: a Zoom or Teams web call, or any video that contains one or two faces.

- [ ] On Setup choose **Zoom / Teams capture**. The text explains that shared-tab audio is requested only if speech analysis is ticked, and that window sharing never includes audio.
- [ ] Tick consent and press **Start calibration**. The browser's share picker opens.
- [ ] With speech **unticked**, choose a **Chrome Tab**. The browser's picker does not offer a "Share tab audio" option. Calibration starts and no "NO TAB AUDIO" note appears (none is expected, because no audio was requested).
- [ ] Repeat with speech **ticked**: the picker now offers "Share tab audio". Tick it. Calibration starts and no note appears. (Fovea still does not analyze that audio.)
- [ ] A "Face lock" group appears on the dashboard. With two or more faces visible, boxes are drawn around them and the tracked one is labeled. Click a different face: its box says "SUBJECT LOCKED". **Release lock** removes the lock. **Lock next face** moves it from one face to the next.
- [ ] Stop sharing with the browser's "Stop sharing" button: a "SIGNAL LOST" message appears.
- [ ] With speech ticked, repeat choosing a **Window** instead of a tab: a "NO TAB AUDIO: share a browser tab to include audio" note appears and analysis continues. With speech unticked, no note appears.
- [ ] Repeat, and close the picker without choosing: you return to Setup with a "SCREEN SHARE CANCELLED OR BLOCKED" message.
- [ ] With speech ticked, the transcript panel states that only the microphone is heard.

## 8. Keyboard-only pass

Do not use the mouse for this whole section. Use Tab, Shift+Tab, Enter, Space, arrow keys and Escape. Use the demo so no camera is needed.

- [ ] Landing: Tab reaches **Begin setup** and **Try demo mode** with a clearly visible focus ring.
- [ ] Pressing Enter on **Try demo mode** opens Setup. Focus lands on the SETUP heading and the browser tab title reads "Setup | Fovea".
- [ ] Setup: Tab visits the source options (arrow keys change the selection), the speech checkbox, the consent checkbox (Space ticks it), **Back** and **Start**. **Start** is skipped while it is disabled, and the reason text is still on screen.
- [ ] Start the demo with the keyboard. Focus lands on the CALIBRATING BASELINE heading. **Cancel** is reachable by Tab.
- [ ] When the dashboard appears, focus moves to the FOVEA heading and the title reads "Dashboard | Fovea".
- [ ] The first Tab stop on the live screens is the "Skip to live panels" link. Pressing Enter on it moves focus to the live area.
- [ ] Every control in the session group (Start, Pause, End session + report, Exit demo, Preview report, Wipe, Sound) is reachable in a sensible order and works with Enter or Space.
- [ ] **Wipe session data** opens a confirmation. **Escape** cancels it and focus returns to the Wipe button.
- [ ] Press **D**: the debug panel opens and takes focus. Arrow keys move a slider. **Escape** closes it and focus returns to where it was.
- [ ] Press **M**: sound toggles. Press **1** or **2** during the demo: a forced scenario starts (it is labeled "MANUAL SCENARIO").
- [ ] In the footer, untick "Single-key shortcuts": **1**, **2**, **D** and **M** now do nothing. Tick it again and they work.
- [ ] Untick "CRT effects": the scanlines and vignette disappear.
- [ ] When the report opens, focus is on **Close**. Tab cycles through Download PDF, Close and the preview frame, and never reaches the page behind. **Escape** closes it and focus returns to the control that had it before.
- [ ] A visible focus ring appears on every interactive element, and focus is never lost into an invisible place.
- [ ] With two faces on screen (section 7): **Lock next face** and **Release lock** work from the keyboard.

## 9. Screen reader announcements

Use NVDA with Chrome, or Narrator with Edge. Start the screen reader before the demo. Use the demo so the timing is predictable.

- [ ] On each screen change the new heading is read ("SETUP", "CALIBRATING BASELINE", "FOVEA").
- [ ] On the calibration screen the progress ring is announced as "Calibration progress" with a percentage when you navigate to it.
- [ ] At about 10 s you hear "Calibration complete. Live dashboard."
- [ ] When the gauge changes band and holds it for about 1.5 seconds you hear "Confidence band: Suspicious." and later "Confidence band: Alert." You do not hear one announcement per tick.
- [ ] At about 26 s the alert interrupts and reads "AI DETECTED at 89%. Gaze pattern is consistent with reading from a script." (the percentage may differ by a point or two).
- [ ] At about 39 s the INCONSISTENCY INDICATOR box is announced with both quotes.
- [ ] At about 40 s you hear "FALSE at 82%. A stress or inconsistency indicator coincided with visual signals."
- [ ] The event timeline's list of flagged moments is readable, so the chart is not the only way to get that information.
- [ ] The gauge reads a value and band (for example "82% ALERT") when you navigate to it.
- [ ] With a live webcam: pressing Pause announces "Analysis paused. The camera stays on." and Resume announces "Analysis resumed."
- [ ] No announcement is repeated or drowned out in a way that hides an alert.

## 10. Agent Hooks panel

The hooks are in `.kiro/hooks/*.json` and use the Kiro v1 schema from the official docs (https://kiro.dev/docs/hooks/). Four hooks are defined across three files. The old `.kiro.hook` files were removed.

Important: Kiro must be opened on the folder that contains `package.json` and `.kiro/hooks/`. If you open a parent folder, Kiro will not find these hooks, and the commands would run in the wrong directory.

Detection

- [ ] Open the repo folder in Kiro. In the Kiro panel, open **Agent Hooks**. The list shows `detector-tests-on-save`, `ui-typecheck-on-save`, `ui-color-tokens-on-save` and `no-network-guard-on-save`, each enabled.
- [ ] None carries a "legacy" label or an upgrade badge, and none is listed twice.

Firing. The docs describe `PostFileSave` as firing when the **agent** saves a file. They do not say clearly whether your own saves in the editor also fire it, so test both and record the answer.

- [ ] Ask the Kiro agent to add a harmless comment to `src/detectors/sustain.ts`. The detector-tests hook runs `npm test` and its output shows the tests passing. Revert the comment afterwards.
- [ ] Add a harmless comment to the same file yourself in the editor and save it. Record whether the hook ran: ______.
- [ ] Ask the agent to add the line `const x = '#ff00ff';` to a file in `src/ui`. The color-tokens hook runs and reports "RAW HEX COLOR FOUND". Revert it.
- [ ] Ask the agent to add `fetch('/x')` to a file outside `src/tracking/modelLoader.ts`. The network-guard hook reports "NETWORK CALL DETECTED". Revert it.
- [ ] If any hook output says `npm` or `node` is "not recognized", Node is not on the PATH Kiro was started with. Restart Kiro (or your machine) after installing Node, and try again.

## 11. Git pre-commit hook

This is not a Kiro hook, but the README relies on it. It ran and passed on the last three commits. The blocking path has not been tried.

- [ ] `git config core.hooksPath` prints `.githooks`.
- [ ] Add `fetch('/x')` to a file in `src/`, stage it and try to commit. The commit is blocked with "NETWORK CALL DETECTED". Unstage and revert the change afterwards. Do not push.
- [ ] Add a raw color such as `'#fff'` to a file in `src/ui`, stage it and try to commit. The commit is blocked with "RAW HEX COLOR FOUND". Revert it.

## 13. Evidence integrity and session audit

Nothing here has been tried in a browser. The record is tamper-evident on this device only. It is not a signature.

- [ ] Run Demo Mode to the end and press End session. The report preview opens quickly and shows a 64-character PDF SHA-256, a session record hash and a "Copy hash" button.
- [ ] Download the PDF, then run `certutil -hashfile file.pdf SHA256` and compare the result with the hash on screen. They are equal.
- [ ] Read the last PDF page ("Session integrity record"). The layout is readable, the required hedge text is present, and the chain links show the first and last 8 characters.
- [ ] Download the audit file. It is JSON with the record, the chain and the PDF hash.
- [ ] Press "Re-check stored evidence". It says the stored data matches the record, and says it only compares this device's data with this device's record.
- [ ] In DevTools, Application, IndexedDB, change a stored event (for example its confidence) and press "Re-check stored evidence". It says the stored data differs from the record at an event number.
- [ ] Press "Wipe session data". The `audit` store in IndexedDB is empty, and the events are gone. The downloaded audit file is unchanged.
- [ ] Switch the browser offline after the report code has loaded. End session, hashing and the audit file all still work.

## 12. Results log

Write one line per failed or surprising step. Leave it empty if nothing went wrong.

| Section and step | What happened |
|---|---|
| | |
