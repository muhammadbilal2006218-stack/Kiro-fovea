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
- [ ] The gauge goes yellow (ELEVATED) at about 20 s, then red (ALERT) at about 23 s.
- [ ] At about 26 s the **POSSIBLE AI READING** stamp plays (about 0.6 s of glitch) with an alert sound. The alerts panel reads about "POSSIBLE AI READING at 89%. Gaze pattern resembles line-by-line reading. Indicator for human review." A red mark numbered 1 appears on the event timeline and the list under it shows "1. T+00:26 POSSIBLE AI READING" with a confidence near 89%.
- [ ] Open **Why?**. The rows add up to the raw confidence. The Contradiction and Latency rows show points and are not marked "disabled" (the demo has a scripted transcript).
- [ ] The gauge falls back through yellow to green between about 30 s and 36 s.
- [ ] At about 39 s the transcript shows "I have 8 years of experience with Python." and a red POSSIBLE INCONSISTENCY (FOR HUMAN REVIEW) box shows the two quotes side by side.
- [ ] At about 40 s the **POSSIBLE INCONSISTENCY** stamp plays with sound, at about 82%. Mark 2 appears on the timeline.
- [ ] Exactly two alerts appear in total (one POSSIBLE AI READING, one POSSIBLE INCONSISTENCY).
- [ ] The event timeline and the blink statistics carry a "SIMULATED" label.
- [ ] **Pause** is disabled, and the text "Pause is not available in demo mode." is visible.

Report (at about 60 s)

- [ ] The report preview opens by itself, with Download PDF and Close buttons.
- [ ] The PDF has 8 pages: cover, session observation summary, gaze summary, timeline, two event pages, methodology and limitations, and a privacy page.
- [ ] Cover: the header says GAZE OBSERVATION REPORT and the title says INTERVIEW OBSERVATION SUMMARY. Source "Demo scenario (simulated data)", flagged events 2, a line "Speech analysis: not used (demo mode)", and the degraded modes include "Simulated data: no camera or microphone was used".
- [ ] Page 2 is titled SESSION OBSERVATION SUMMARY and says "2 flagged moments in this session.", "POSSIBLE AI READING: 1" and "POSSIBLE INCONSISTENCY: 1". It shows a stacked colored bar and a duration and percentage for each of Normal, Elevated and Alert (roughly 18 s, 15 s and 17 s, about 50 s observed of a session of about 60 s). It lists the signals involved (for example Reading pattern, Gaze darting and Contradiction), and says it is "not a score, a ranking or a verdict".
- [ ] Page 3 shows the confidence timeline with marks 1 and 2 and the list of flagged moments.
- [ ] Each event page shows a photo (the stylized face with red iris rings), the exact confidence to one decimal, the time, the signals and plain-English reasons. Event 2 quotes both conflicting sentences.
- [ ] The second-to-last page has the methodology, limitations and the disclaimer ("not proof of deception or cheating", "never replace one").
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

This step records behavior. It cannot prove that no audio leaves the device: with speech on, the browser's speech service may receive microphone audio.

- [ ] On Setup, tick the speech checkbox. The microphone state line appears.
- [ ] After you start, the camera prompt comes first. The microphone prompt comes later, from the browser's speech recognition, because the webcam is requested with video only. Allow it. The dashboard chip says SPEECH ON and a privacy note says Chrome and Edge may send microphone audio to their own speech service.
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
- [ ] Put a paragraph on a second monitor off to one side and read it line by line for about 10 seconds. Record whether POSSIBLE AI READING fires and after how long: ______. (The goal was about 10 seconds. The thresholds were tuned on synthetic data, so adjust them with the **D** panel if needed.)
- [ ] **Pause**: the PAUSED overlay appears, the camera light stays on, and the timer keeps running. **Resume**: no calibration screen appears, and the gauge restarts from near zero.
- [ ] Disable or unplug the camera while running: a "SIGNAL LOST" message appears and **Start** becomes enabled. Press **Start**: calibration runs again.
- [ ] Switch camera (if you have two) from the source row: calibration runs again, and the session continues.
- [ ] **End session + report**: the camera light turns off and the PDF opens. The photos are real camera frames with red iris rings.
- [ ] Optional, needs speech ticked on Setup: say "I have 5 years of experience with Python", wait, then "I have 8 years of experience with Python" while glancing around quickly. Record whether POSSIBLE INCONSISTENCY fires and the two quotes show: ______.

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

Report preview focus (changed after the first verification run; re-check with the keyboard and then with a screen reader):

- [ ] Press **End session + report** with Enter. When the report opens, focus is on **Close**. Leave it for 10 seconds while the page keeps updating: focus stays where you put it and does not jump back to Close.
- [ ] Tab and Shift+Tab cycle between **Download PDF** and **Close** only. The preview frame is not a Tab stop, and focus never reaches the page behind.
- [ ] Press Escape. The preview closes. After the session has ended, **End session + report** is disabled, so focus lands on the FOVEA heading, not on the page body.
- [ ] Focus **Preview report** and press Enter, then press Escape or activate **Close**. Focus returns to **Preview report**.
- [ ] Click inside the PDF with the mouse, then press Tab and Escape. Write down what happens. Keys pressed inside the PDF viewer are handled by the viewer and may not reach the page, so Escape may do nothing there. **Download PDF** and **Close** still work with Tab and Shift+Tab.

## 9. Screen reader announcements

Use NVDA with Chrome, or Narrator with Edge. Start the screen reader before the demo. Use the demo so the timing is predictable.

- [ ] On each screen change the new heading is read ("SETUP", "CALIBRATING BASELINE", "FOVEA").
- [ ] On the calibration screen the progress ring is announced as "Calibration progress" with a percentage when you navigate to it.
- [ ] At about 10 s you hear "Calibration complete. Live dashboard."
- [ ] When the gauge changes band and holds it for about 1.5 seconds you hear "Confidence band: Elevated." and later "Confidence band: Alert." You do not hear one announcement per tick.
- [ ] At about 26 s the alert interrupts and reads "POSSIBLE AI READING at 89%. Gaze pattern resembles line-by-line reading. Indicator for human review." (the percentage may differ by a point or two).
- [ ] At about 39 s the POSSIBLE INCONSISTENCY (FOR HUMAN REVIEW) box is announced with both quotes.
- [ ] At about 40 s you hear "POSSIBLE INCONSISTENCY at 82%. A possible inconsistency coincided with unusual gaze signals. Indicator for human review."
- [ ] The event timeline's list of flagged moments is readable, so the chart is not the only way to get that information.
- [ ] The gauge reads a value and band (for example "82% ALERT") when you navigate to it.
- [ ] With a live webcam: pressing Pause announces "Analysis paused. The camera stays on." and Resume announces "Analysis resumed."
- [ ] No announcement is repeated or drowned out in a way that hides an alert.

Calibration, the demo note and the report preview (changed after the first verification run):

- [ ] During the 10 second calibration the screen reader says "Measuring baseline." once, then "Measuring baseline: 25 percent.", 50 percent and 75 percent. It does not read a new number every tenth of a second. Moving to the progress ring still reads "Calibration progress" and its value.
- [ ] When the calibration is on hold ("On hold: waiting for usable video...") or has no subject ("No subject: face the camera..."), that text is read once when it appears, not repeatedly.
- [ ] While the demo runs, the amber "DEMO MODE: scripted simulation..." note is not read out on its own as its percentage changes. Moving to it with the screen reader's reading keys still reads it. Band changes and alerts are still announced.
- [ ] When the report opens, "REPORT PREVIEW" and the focused **Close** button are announced. When it closes, the new focus target is announced.
- [ ] The telemetry line on the dashboard says "CALIBRATING BASELINE n%" only while the tracker is calibrating. If you hear it repeating the number during a recalibration, write it in the results log (it was not changed and was not seen in any run).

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

## 12. Eye evidence in the PDF

The eye close-up, the before / during / after strip, the gaze summary page and the gaze log are covered by unit tests of the pure parts (crop box, gaze bins, cap, PDF text) and nothing else. None of the steps below has been run. Use a real webcam for the first block and Demo Mode for the second, because the demo face is a drawing and says nothing about alignment.

Alignment and gaze direction (real webcam):

- [ ] Run a live session, calibrate, then trigger a flagged moment (read from a second monitor, or press **1** on the dashboard). Open the report. Each flagged event has an eye close-up beside the full photo. The close-up shows both eyes, and the red iris rings sit on the irises, not beside them.
- [ ] The red gaze arrow points the way you were looking at that moment. Repeat while looking clearly to your left, right, up and down. If the arrow or the caption direction is reversed on any axis, write it in the results log. The sign of the head-pose part of the gaze angles has not been checked on a real face.
- [ ] The caption says "toward the subject's left" when you look to your own left. The page states that left and right are the subject's own. If the caption names the opposite side, the left/right mapping needs fixing.
- [ ] Move your face to the edge of the frame and trigger an event. The close-up is still produced or is replaced by "Eye close-up not available for this event". The alert and the full photo are not affected, and nothing throws in the console.
- [ ] Cover the camera or turn away, then trigger an event with **1**. The event is still stored, with the notice instead of a close-up.

Handedness of the arrow and the caption:

- [ ] In a close-up the arrow is drawn on the picture exactly as the camera saw it, while the caption is in the subject's own view. On an unmirrored webcam, look clearly to YOUR left. The caption says "toward the subject's left" and the arrow points toward the RIGHT of the picture. Check that this reads sensibly, and decide whether a one-line note on the page would help a reviewer.
- [ ] If you have the CV branch's debug harness (`feat/cv`, "Raw sign test" row), look to your own right. The harness should show `x` positive and `ah` negative, and the PDF caption and the plot should say the subject's right. If they disagree, write it in the results log.
Before / during / after strip:

- [ ] On an event, the strip shows up to five small crops labeled about -4.0 s, -2.0 s, DURING, +2.0 s and +4.0 s. They show the eye region at those moments. Offsets can differ by up to a second, because the labels use the real capture times.
- [ ] End the session less than 4 seconds after an event. The "after" crops are missing for that event and the page does not break.
- [ ] Pause during the 4 seconds after an event. The "after" crops that would have been taken while paused are skipped, not filled with a stale frame.

Gaze summary page:

- [ ] The page comes right after the observation summary. Its direction times add up to the observed gaze time, and the six percentages add up to about 100%.
- [ ] Look away from the screen for a known 10 seconds. The "time directed away from the camera" is close to 10 seconds.
- [ ] The session eye-contact ratio and the calibration baseline ratio are both shown. The wording says a difference is a description and not a finding.
- [ ] The scatter plot shows dots around the center, a dashed box for the away limits, and red dots near flagged moments. The subject's right is on the right of the plot.
- [ ] A session with no face found for its whole length (cover the camera after calibrating) prints "No gaze data was recorded in this session." instead of an empty chart.

Direction wording and the caption:

- [ ] Under the direction breakdown a small note says LEFT, RIGHT, UP and DOWN count only gaze within the away limits (14 deg sideways, 12 deg up or down), and that anything beyond them is counted as AWAY.
- [ ] Look clearly down at the keyboard for a few seconds, then clearly up at the ceiling. In the scatter plot the downward dots sit below the centre, next to the DOWN label, and the upward dots sit above it, next to UP. If they are the other way round, write it in the results log (the sign of head pitch has not been checked on a real face).
- [ ] On an event page the caption's REASON is the strongest cause (for example the held-away gaze), not simply the first line of the list below it. The full list of reasons is still on the page.

Cost, caps and wipe:

- [ ] While running a live session, watch the FPS shown on the dashboard. It does not drop below the usual 30 (or 15 on a slow machine) when a strip crop is taken every 2 seconds. Memory in DevTools stays flat over a few minutes. This was reasoned about and not measured.
- [ ] Trigger more than 25 events (press **1** each time the 10 s cooldown ends, so about 5 minutes). Close-ups count toward the 50-image cap: the lowest-confidence oldest events lose their photo, close-up and strip together and keep their times, confidences and reasons.
- [ ] Reload the page after a session. The stored session still builds a report that includes the gaze summary (IndexedDB version 2 keeps the gaze log).
- [ ] Press **Wipe session data**. In DevTools, Application, IndexedDB, `fovea-session`, the `events`, `timeline`, `gaze` and `meta` stores are empty.
- [ ] Open a PDF that has close-ups. Read every page: the close-up, caption, strip and plot do not overlap each other or the footer, and no text runs off a page. The PDF text says eye images stay on this device only and are removed by Wipe session data. Nothing says or implies the person lied, cheated, or that anything is proof.

## 13. Wording, labels and speech handling

Covers the label change (POSSIBLE AI READING, POSSIBLE INCONSISTENCY), the shared privacy sentences and the speech changes. The label text and the PDF text have unit tests. Nothing below has been run in a browser.

Labels and announcements:

- [ ] Stamp width. Trigger POSSIBLE INCONSISTENCY (press **2** on the dashboard) at a wide desktop window, a half-width window and a phone-sized window (DevTools device mode, about 360 px). The full label stays inside the video stage and readable, on one line or wrapped onto two. It is never cut off.
- [ ] With a screen reader on, trigger each flag. The alert reads "POSSIBLE AI READING at NN%. Gaze pattern resembles line-by-line reading. Indicator for human review." and "POSSIBLE INCONSISTENCY at NN%. A possible inconsistency coincided with unusual gaze signals. Indicator for human review." The stamp itself is not read out.
- [ ] The event photo in the PDF is stamped with the same label in its footer, and the event page heading reads "EVENT 1: POSSIBLE AI READING".
- [ ] Nowhere on the Landing, Setup, dashboard or PDF do the words "AI DETECTED", "FALSE", "forensic" or "integrity" appear as a label or title.
- [ ] The contradiction box on the transcript panel is headed POSSIBLE INCONSISTENCY (FOR HUMAN REVIEW).

Reading wording:

- [ ] No event page, caption or methodology text says "left to right". The reading sentence says the gaze drifted slowly "in one direction" and swept back, "at least once" for a single cycle and "at least N times" for more.
- [ ] The methodology page says "repeated slow drifts of the gaze in one direction".
- [ ] The middle band is called Elevated on the gauge, in the band-change announcement and in the PDF, and the word Suspicious appears nowhere on screen or in the PDF.
- [ ] Open a downloaded PDF and look at its title in the viewer's tab or Document Properties. It reads "Fovea gaze observation report" followed by the case ID, with no "dossier".
- [ ] The speech checkbox on Setup reads "Enable speech analysis (may send mic audio to your browser's speech service)", with "may send" and not "sends".

Privacy wording:

- [ ] Landing page, Setup consent box and the in-app note shown while listening each say that video and eye-tracking analysis run in the browser and nothing is uploaded, that speech is optional and Chrome and Edge **may** send microphone audio to their speech service, and that photos, eye images, transcript excerpts and reports stay on this device and are removed by Wipe session data.
- [ ] The last PDF page is titled PRIVACY AND DATA HANDLING and says the same three things.
- [ ] Setup shows "Recognition uses your browser language." next to the speech checkbox.

Speech handling:

- [ ] With speech unticked, a browser without speech recognition shows no speech message anywhere. With speech ticked in such a browser, the Setup screen shows "Speech recognition is not available in this browser. Analysis will use visual signals only." next to the checkbox, and the dashboard compatibility notice shows it too.
- [ ] Webcam with speech **ticked** in Chrome: the camera prompt appears, then the microphone prompt from speech recognition, then SPEECH ON and a listening status. Speak a sentence and see it in the transcript panel. If the speech path does not start after the camera comes on, write it in the results log. This is the one behavior that changed in the webcam capture code.
- [ ] In DevTools, `chrome://webrtc-internals` or the tab's microphone indicator shows one microphone capture (the recognition), not two.
- [ ] Webcam with speech **unticked**: no microphone prompt and no microphone indicator.
- [ ] The PDF cover has a "SPEECH ANALYSIS" line: "enabled" when ticked and "not enabled (by choice)" when not. "Speech analysis off" does not appear under DEGRADED MODES.

## 14. Video quality guard

The dark and blurry check is a plain pixel test. Every limit is a starting value. They have been checked on synthetic pictures only and on no real camera, so this section is where they get tuned. The design aim is that normal use never shows a notice, so a notice in good light is a bug in the limits, not in your lighting.

Read the raw numbers first. Run `npm run dev` (the numbers are not in the production build), open the browser console and filter for `[quality]`. Every half second it prints `brightness`, `contrast`, `sharpness`, `relative` (sharpness against contrast squared), what the single sample looked like (`raw`) and the debounced `state`. The last 600 rows (5 minutes) are kept in `window.__foveaQuality`. To copy them: `copy(JSON.stringify(__foveaQuality))`. The limits are in `QUALITY_CONFIG` at the top of `src/capture/frameQuality.ts`. To trigger a notice, a picture must pass the **enter** limits for 1.5 s. To clear it, it must pass the wider **exit** limits for 1 s. The numbers to compare with are in `.kiro/specs/capture/design.md`.

Use a live webcam session (not Demo Mode, which skips the check).

Record normal numbers (these steps decide whether the limits suit your camera):

- [ ] In normal room light, face the camera for a minute and write down the typical `brightness`, `contrast`, `sharpness` and `relative`: ______. Expected, from the synthetic scenes and not measured: brightness 40 or more, contrast 15 or more, sharpness well above 8, relative above 0.012. If your own `relative` is below 0.012, or `sharpness` is below 8, in good light, the blur limit is too close for your camera: lower `blurEnter` before anything else.
- [ ] Repeat with a plain wall behind you and with a busy background. Write down the numbers: ______.
- [ ] Lower the room light step by step. Write down the brightness and contrast at which the picture looks too dark to you, and at which the notice appears (it should appear only below brightness 20 together with contrast 25, or contrast below 4): ______.

No false notice:

- [ ] Run a full session of at least 5 minutes in normal lighting (calibration, then the dashboard). VIDEO TOO DARK and VIDEO TOO BLURRY never appear, and no `raw` value other than `ok` lasts for more than a second or two.
- [ ] In a slightly dim room (one lamp, not the ceiling light) the notice never appears.
- [ ] Switch the room light off and on again within a second. No notice.
- [ ] Walk a hand in front of the lens for about a second. No notice.
- [ ] Move your head quickly from side to side for ten seconds. No notice, and the `sharpness` stays well above 4.
- [ ] If your camera has autofocus, move a close object in and out of view so it refocuses a few times. No notice.
- [ ] Shake the laptop or camera briefly. No notice.
- [ ] The first seconds after Start, while the camera sets its exposure, show no notice, or one that clears by itself. Write down what you see: ______.
- [ ] The frame rate shown on the dashboard stays at its usual value (30, or 15 on a slow machine) with the check running, and does not dip at the half-second marks.

Lens covered:

- [ ] On the dashboard, put a cover or your hand over the lens. Within about 2 seconds a VIDEO TOO DARK notice appears. There is no sound. A screen reader says "Video too dark. Analysis is on hold." once, politely, and the notice itself is not read a second time.
- [ ] Keep it covered for 30 seconds. No POSSIBLE AI READING or POSSIBLE INCONSISTENCY alert appears, no new photo is added, and pressing **1** or **2** does nothing.
- [ ] Uncover it. After about 1 second the notice clears and the screen reader says the video quality is back to normal. The baseline is not measured again (the dashboard stays up) and flagging works again.
- [ ] Cover the lens with a finger in a lit room (a flat, pink picture). Write down what the notice says: ______. A flat picture is reported as dark whatever its brightness.
- [ ] End the session and open the report. The cover says "Video quality: unusable for about 30 s (dark)" (give or take a few seconds) and the note under it. The timeline for that stretch is a flat line at 0% with no gap.

Calibration:

- [ ] Start a webcam session and cover the lens during the 10 s calibration. The panel says "ON HOLD: waiting for usable video" and VIDEO TOO DARK is shown, not NO SUBJECT. The ring does not advance. Uncover it. The ring starts again from 0 about a second later and the 10 seconds run to the end.
- [ ] Cancel works while the notice is showing.

Blur and other pictures:

- [ ] Defocus the view (turn the focus ring if there is one, or smear the lens with a clean cloth). Write down whether VIDEO TOO BLURRY appears and how blurred the view had to be: ______. Only a heavy defocus is expected to trigger it. A mild defocus should not. If you see a heavy defocus that is never flagged, write down the `sharpness` and `relative` values: ______.
- [ ] Point the camera at a plain, evenly lit wall with nothing on it. Write down what the notice says, if any: ______.
- [ ] Share a window with **Zoom / Teams capture**, then minimize that window. Write down what happens: a notice, a frozen picture, or a black picture. A frozen picture will not trigger the notice, because it is still sharp.
- [ ] Share a window that shows protected (DRM) video, or a locked screen, if you have one. It should show VIDEO TOO DARK.

Other states:

- [ ] Pause while the notice is showing. The notice goes away and the PAUSED overlay shows. Resume with the problem still there. The notice comes back after about 1.5 s.
- [ ] Switch to another camera while the notice is showing. The state starts again from OK.
- [ ] Once a notice is showing, bring the light up slowly until the picture is just usable. The notice stays until the picture is clearly better (brightness 30 and contrast 35, or contrast 7), and then clears after about 1 s, without flicker.
- [ ] Reload after a session with a bad period, then open the stored session. The report builds and still shows the quality line (IndexedDB keeps the intervals in the session meta).
- [ ] Build the production bundle (`npm run build`, `npm run preview`). The console shows no `[quality]` lines and `window.__foveaQuality` is undefined.
## 15. Results log

Write one line per failed or surprising step. Leave it empty if nothing went wrong.

Phase 5 agent run. Method: Edge 158 headless driven over the DevTools protocol by throwaway scripts (not in the repo), against the production preview build (and the dev server for section 14). Offline was emulated in the browser (`Network.emulateNetworkConditions`), not by switching Wi-Fi off. The webcam was a synthetic canvas stream with no face, and most runs used Demo Mode. Key presses were sent as real key events. Nothing below was done on a real camera, with a screen reader, in a PDF viewer, or by a person. No checkbox in this file was ticked. Status key: PASS (agent, headless, synthetic), PARTLY, FAIL, NOT RUN (reason). "DOM text" means the text in the page's live regions was read. It does not mean a screen reader read it out.

| Section and step | What happened |
|---|---|
| 5.1 | PASS. On Landing and Setup the only requests were `index-*.js`, `index-*.css`, two fonts and the favicon. No `buildReport-*.js`. |
| 5.2 | PASS. After Start demo, `/assets/buildReport-*.js` was in the request list within 1.5 s, with no message on screen. |
| 5.3 | PASS. The request list had 7 entries before the report and 7 after. All same-origin. |
| 5.4, 5.5 | PASS with a caveat. Offline was set about 3 s into the demo with the builder already loaded. The report preview opened and a valid PDF (`%PDF-1.3`, 6 pages, 1.98 MB) was read back from the preview frame. The script pressed End session + report at about 25 s instead of waiting for the demo's own end. The online run did open the report by itself. |
| 5.6, 5.7 | PASS with a caveat. The builder file was blocked by URL (`Network.setBlockedURLs`), not by Offline throttling. No message during the demo. The script pressed End session + report at about 27 s. REPORT BUILDER NOT LOADED appeared with a Try again button. The 60 s timing was not observed. |
| 5.8 | PARTLY. After unblocking, Try again opened the report. That the browser's `online` event starts a `buildReport-*.js` request by itself was NOT verified. |
| 5.9 | NOT RUN. Needs a real webcam session and the model. |
| Network, speech off (asked for in the brief) | PASS for the demo run: 7 resource entries, all same-origin. Limit: this is the page's resource list, not a full network log. Webcam path not run. |
| 8.1 | PASS. Tab reached BEGIN SETUP then TRY DEMO MODE. Every stop had a non-empty outline or box-shadow. Whether the ring looks clearly visible was not judged. |
| 8.2 | PASS. Enter on Try demo mode: focus on the SETUP heading, title "Setup \| Fovea". |
| 8.3 | PARTLY. Entering Setup through Try demo mode selects the demo source, so the walk was: source radios, consent checkbox, Back, footer checkbox. The speech checkbox is disabled in demo and was skipped. Start was skipped while disabled, and "Confirm that all participants agree" stayed on screen. ArrowRight twice moved the selection to Demo mode. Space ticked consent, and Start then took focus. The webcam-source stops (camera select, Check camera, speech checkbox) were NOT RUN. |
| 8.4 | PASS. Enter on Start demo: focus on CALIBRATING BASELINE, title "Calibrating baseline \| Fovea". Cancel was the first Tab stop. |
| 8.5 | PASS. Dashboard: focus on the FOVEA heading, title "Dashboard \| Fovea". |
| 8.6 | PASS. From the start of the page the first Tab stop was "Skip to live panels". Enter moved focus to `main#live-main`. |
| 8.7 | PARTLY. In Demo Mode the Tab order was End session + report, Exit demo, Wipe session data, Sound, Why?, two footer checkboxes. Start, Pause and Preview report are disabled in demo and were skipped. Enter on End session opened the preview. Enter on Wipe opened the confirmation. Start, Pause and Preview report were NOT RUN. |
| 8.8 | PASS. Wipe opened a confirmation (CONFIRM WIPE and CANCEL). Escape closed it and focus returned to the Wipe button. |
| 8.9 | PASS. D opened the panel and focus moved to "CLOSE (D)". ArrowRight twice moved the first slider from 0.85 to 0.87 (set back afterwards). Escape closed the panel and focus returned to the Sound button that had it before. |
| 8.10 | PASS. M toggled SOUND ON and SOUND OFF. Key 1 raised a POSSIBLE AI READING at 91% marked "(MANUAL SCENARIO)" about 4 s later. Key 2 raised the POSSIBLE INCONSISTENCY stamp about 1 s later. |
| 8.11 | PASS. With "Single-key shortcuts" unticked (Space on the checkbox), M, D, 1 and 2 did nothing. Ticked again, M worked. |
| 8.12 | PASS in the DOM. Unticking "CRT effects" took the page from 2 overlay elements to 0. How it looks was not viewed. |
| 8.13 | PARTLY, and surprising. When the report opened, focus was on Close. In Edge headless, Tab went Close, then the preview frame, and after that focus ended on the document body. Download PDF was not reached in 8 Tab presses, and Escape did nothing while focus was on the body. This matches the known limit in the README (the PDF frame is outside the focus trap), but headless Edge has no browser toolbar, so it is not conclusive. When the preview was opened with End session and closed with Escape, focus landed on the body, because the End session button that had focus is disabled once the session ends. A keyboard user loses their place. |
| 8.14 | PARTLY. All 25 or so stops on Landing, Setup, Calibration and the dashboard had a ring. The preview frame had none, and focus on the body is invisible. |
| 8.15 | NOT RUN. Needs two faces. |
| 9.1 | PARTLY. DOM only: focus moved to the heading on each screen change (SETUP, CALIBRATING BASELINE, FOVEA). Whether a screen reader reads them was NOT RUN. |
| 9.2 | PARTLY. DOM only: the ring is `role=progressbar`, label "Calibration progress", value 15 at the time read. |
| 9.3 | PASS (DOM text). A polite region got "Calibration complete. Live dashboard." at 10.1 s. |
| 9.4 | PASS (DOM text). "Confidence band: Elevated." at 21.0 s and "Confidence band: Alert." at 24.6 s. Later changes were announced at 31.5 s (Elevated), 35.9 s (Normal), 40.8 s (Alert), 51.2 s (Elevated) and 57.7 s (Normal). Eight band announcements in 60 s, not one per tick. |
| 9.5 | PASS (DOM text). Assertive region at 26.6 s: "POSSIBLE AI READING at 89%. Gaze pattern resembles line-by-line reading. Indicator for human review." |
| 9.6 | PARTLY. The transcript showed both quotes at 39.0 s. The box is `role="alert"` in `TranscriptPanel.tsx`. My region log recorded the transcript region and not the box itself, so the announcement of the box was not confirmed. |
| 9.7 | PASS (DOM text). Assertive region at 40.0 s: "POSSIBLE INCONSISTENCY at 82%. A possible inconsistency coincided with unusual gaze signals. Indicator for human review." |
| 9.8, 9.9, 9.10 | NOT RUN. The timeline text list and the gauge's accessible name were not read from the DOM. Pause and Resume need a live webcam. |
| 9.11 | Surprising. Two polite `role=status` regions change very often, with no screen reader to show what happens. The calibration line "MEASURING BASELINE n%" changed about every 0.1 s (about 100 updates in 10 s). The amber demo note "... (21%)" changed about every 0.6 s for the whole 60 s (about 100 updates). A screen reader may read many of these and drown out other announcements. Check this first when you run section 9. An sr-only status region also showed "IDLE" at the end of the session. |
| 8.13 and 9.11 after the fix (agent re-run, headless Edge, production build) | PASS for the DOM and focus only. Calibration live text now changes four times in the 10 s ("Measuring baseline.", then 25, 50 and 75 percent) instead of about 100 times. The demo note is no longer a live region. Over a whole 60 s demo the page's live regions changed 26 times (raw DOM mutation records: band changes, alerts, calibration steps, transcript lines, event counts), instead of about 200. Preview: it opened on Close, focus stayed on Close for 2.5 s while the app kept rendering, Tab and Shift+Tab cycled Download PDF and Close only, and Escape closed it. After the auto-open, focus went to the FOVEA heading (End session is disabled by then). When opened from Preview report, focus went back to Preview report, both with Escape and with Enter on Close. NOT verified: a real screen reader, and what happens after clicking inside the PDF with the mouse (keys inside the viewer do not reach the page). The telemetry line can still show "CALIBRATING BASELINE n%" in a polite region during a recalibration. It was not seen in any run and was not changed. |
| 12.1 to 12.7 (close-up alignment, arrow direction, caption side, edge of frame, covered camera, handedness, CV harness) | NOT RUN. Need a real face and webcam, or the CV branch harness. |
| 12.8 (strip) | PARTLY. The Demo PDF shows five labels on each event page: "-4.5 s BEFORE, -2.5 s BEFORE, DURING, +2.0 s AFTER, +4.0 s AFTER" on event 1 and "-4.0 s, -2.0 s, DURING, +2.0 s, +4.0 s" on event 2. The crops themselves were not viewed (no PDF viewer). |
| 12.9, 12.10 (after crops with a short or paused ending) | NOT RUN. |
| 12.11 | PASS. In the Demo PDF the gaze summary is page 3, right after the observation summary. Direction times add to 49 s against 50 s observed gaze time. Percentages add to 99. Both are rounding. |
| 12.12 | NOT RUN. Needs a person looking away for a known time. |
| 12.13 | PASS (text). Both ratios are printed (0.66 and 1.00) with "A difference between the two numbers is a description, not a finding." |
| 12.14 | PARTLY. The page has the UP, DOWN, SUBJECT'S LEFT and SUBJECT'S RIGHT labels and a legend that names the dashed away box and the red dots. The dots and box were not viewed. A unit test covers the up and down mapping. |
| 12.15 | NOT RUN. Needs a session with no face found. |
| 12.16 | PASS (text). The away-limits note (14 deg sideways, 12 deg up or down) is under the breakdown. |
| 12.17 | NOT RUN. Needs a person looking down and up. |
| 12.18 | PARTLY. Event 1's REASON is the reading-pattern line, which matches its strongest signal (reading pattern 59.5 pts). The full list is on the page. Event 2 was not checked. |
| 12.19, 12.20 | NOT RUN. Need a live session (frame rate, memory) and more than 25 events. |
| 12.21 | PASS. After a reload, Review stored session offered the stored session. Its button for the report is End session + report (Preview report stays disabled until it is built). It built a 7-page PDF that includes GAZE SUMMARY and "MANUAL SCENARIO" for the forced event. |
| 12.22 | PASS. After Wipe session data and CONFIRM WIPE, the IndexedDB `fovea-session` (version 2) had `events`, `gaze`, `meta` and `timeline` all at 0 records, and the screen went back to SETUP. |
| 12.23 | NOT RUN for layout (no PDF viewer). Text only: the PDF says eye images stay on this device only and are removed by Wipe session data. |
| 13.1 (stamp width) | PASS. POSSIBLE INCONSISTENCY at 1280, 640 and 360 px wide: the stamp box sat inside the video stage each time, wrapped onto two lines (screenshots for 1280 and 360), and was not cut off. |
| 13.2 | PARTLY. Both alert strings above match the step (DOM text). `Stamp.tsx` is `aria-hidden`. A real screen reader was NOT RUN. |
| 13.3 | PARTLY. The event heading reads "EVENT 1: POSSIBLE AI READING". The stamp inside the photo's footer is part of the image and was not viewed. |
| 13.4 | PASS. None of "AI DETECTED", "FALSE", "forensic", "integrity", "suspicious", "dossier" or "left to right" appeared on Landing, Setup (webcam and demo), the dashboard in Demo Mode, or in the Demo PDF text. |
| 13.5 | NOT RUN in the browser. The heading text is a constant covered by a unit test. |
| 13.6 | PARTLY. The Demo PDF has "in one direction" and "at least 2 times" and no "left to right". The single-cycle wording ("at least once") was NOT RUN. |
| 13.7 | PASS (text). The methodology says "repeated slow drifts of the gaze in one direction". |
| 13.8 | PARTLY. "Elevated" is in the PDF and the announcement. "Suspicious" does not appear. I did not read the word on the gauge face. |
| 13.9 | PASS for the PDF metadata text: "Fovea gaze observation report FOV-...", no "dossier". Not viewed in a PDF viewer. |
| 13.10 | PASS. Label reads "Enable speech analysis (may send mic audio to your browser's speech service)". |
| 13.11 | PARTLY. Landing and Setup each say nothing is uploaded, that Chrome and Edge may send audio, and that photos and reports stay on the device and are removed by Wipe session data. The note shown while listening was NOT RUN (needs speech on). |
| 13.12 | PASS (text). The last PDF page is PRIVACY AND DATA HANDLING and says the same three things. |
| 13.13 | PASS. Setup shows "Recognition uses your browser language." |
| 13.14 | PARTLY. With the speech API removed: unticked shows no message on Landing or Setup. Ticked, Setup shows "Speech recognition is not available in this browser. Analysis will use visual signals only." The dashboard notice was NOT RUN. |
| 13.15 to 13.18 | NOT RUN. Need a real webcam and microphone (prompts, one capture, no prompt when unticked). In the Demo PDF the cover line is "Speech analysis: not used (demo mode)". The enabled and "not enabled (by choice)" lines were not seen. |
| 14, no false notice (dim, light off 0.9 s, hand over lens 1 s) | PASS on a synthetic scene during calibration. Dim picture (brightness 59.7, contrast 9) gave no notice. Dark for 0.9 s and for 1.0 s gave no notice. |
| 14, lens covered | PASS during calibration. VIDEO TOO DARK appeared 2.1 s after covering (brightness 4, contrast 0). Panel read "ON HOLD: waiting for usable video". NO SUBJECT was not shown. No sound was checked. The live region held "Video too dark. Analysis is on hold...". |
| 14, uncovered | PASS. Notice cleared 1.3 s after uncovering. Live region then read "Video quality is back to normal. Analysis continues." Whether the ring restarts from 0 and runs 10 s was NOT checked (a face-less stream never completes calibration). |
| 14, flat pink picture (finger) | PASS. Reported as VIDEO TOO DARK after 1.9 s. |
| 14, plain grey wall | Surprising. A flat grey picture at brightness 128, contrast 0 was reported VIDEO TOO DARK after 2.2 s. This follows the "contrast below 4" rule in the doc, so a plain wall in good light shows the notice. Needs a decision on whether that is wanted. |
| 14, blur | Surprising. A 14 px Gaussian blur of the synthetic scene was not flagged (sharpness 16.8, relative 0.0545, raw `ok`). The doc says only heavy defocus should trigger it. Whether 14 px counts as heavy needs a real-camera judgment. |
| 14, Cancel with notice showing | PASS. Cancel returned to Setup. Minor finding: the screen-reader-only live region still contains "Video too dark..." after Cancel. Nothing visible remains. |
| 14, everything that needs a face or the dashboard | NOT RUN. A synthetic stream has no face, so calibration never completes. This covers: no alert, photo or strip while the video is unusable; pressing 1 or 2 doing nothing; the report cover line and flat 0% timeline; Pause and Resume with a notice; the baseline staying; the 5-minute session; frame rate; camera switch; stored-session reload. No browser test covers "no alert or photo or strip during unusable video". Only the classifier and tracker have unit tests. The suppression itself lives in `App.tsx` `process()` and has none. |
| 14, real-camera numbers, autofocus, shake, fast head movement, Zoom/Teams minimize, DRM window | NOT RUN. Needs hardware. |
| 14, production bundle has no `[quality]` lines | NOT RUN. |
| 16, agent run (headless Edge 158, production preview, synthetic camera with no face) | PASS for these only. Setup shows "3. INTERVIEW CHECKS" before "4. CONSENT" with the whole consent notice, and the defaults are the checks on, notes, object check and snapshots off, and an empty candidate ID limited to 60 characters. With the camera denied, the message names the cause. After a later successful start a CAMERA ACCESS DENIED incident is stored at T+00:00, and covering the lens adds a VIDEO UNUSABLE incident at T+00:05. Both are in IndexedDB version 3. No request went to another origin. After a reload, Review stored session lists both in the panel (status NOT RUNNING, warnings 0/5). Clicking "Reviewed, no concern" shows the reviewed text and stores "no_concern". The PDF has "INCIDENTS FOR HUMAN REVIEW" with both incidents, a Session ID equal to the case ID, and no accusing words. Wipe session data empties the incidents store. A version 2 database (one event, a meta record, a timeline) upgrades to version 3 with its data kept, shows no checks panel, and builds a report with no incidents page. |
| 16, everything else | NOT RUN. A synthetic camera has no face, so calibration never finishes. That means the out-of-frame banner, the counter and the cooldown, the phone-use signals and incidents, snapshots, the beep, a hidden tab and pause could not be tried in a browser. They are covered by unit tests of the pure code only. Also NOT RUN: any real person, phone or camera; the phone-object check on a real phone and camera; and a screen reader. |
| 16, phone-object model (agent run, headless Edge 158, production preview, synthetic camera) | PASS for these only. With the option ticked, a session start requested `/models/efficientdet_lite0.tflite` from this site (4,602,795 bytes) and nothing from another origin. No request failed and no object-detector incident was logged over about 9 s of frames. Unticked, the file was never requested. A scan of the source and the built chunks found no remote model host. Timing of the detector alone on 640 x 360 synthetic frames: GPU delegate first call about 2.4 s, then about 34 ms median (41 ms at the 95th percentile); CPU delegate first call 87 ms, then about 49 ms median (56 ms at the 95th percentile). Software rendering, one machine. Because of the 2.4 s first call on the GPU delegate, the loader was then changed to use the CPU delegate only (a unit test pins it). NOT RUN: any real phone, real camera or real hardware, so whether it sees a phone, and its cost in the app, are unknown. |


## 16. Interview monitoring (out of frame, possible phone use)

Added after the first verification run. **Nothing in this section has been run on a real person or a real camera.** A headless run with a synthetic camera covered only the items listed in the section 15 row for section 16. Unit tests cover the timers, the cooldown, the combination and repeat rules, the wording and the report page, but the thresholds are starting values chosen on synthetic data. Everything below needs a person, a webcam, and for the last blocks a phone and a screen reader.

Use Chrome or Edge, **Local webcam** (Demo Mode does not run these checks). Tick a box only when you have done the step yourself. If something differs, write one line in section 15.

Setup and consent:

- [ ] Setup shows "3. INTERVIEW CHECKS" before "4. CONSENT". With the checks on, the notice names what is checked (face in the camera view, where you look and how your head is turned, and a phone-shaped object only if ticked), says it all runs in this browser with no video or audio uploaded, says what is saved, says the checks can be wrong, and points to `docs/FALSE_POSITIVES.md`.
- [ ] Notes mode, the object check, snapshots and the candidate ID start off or empty. Start stays disabled until the consent box is ticked.
- [ ] With the Network tab open for a whole session with the checks on and the object check off, there are no requests to other sites.
- [ ] In Demo Mode the section says the checks are not used, and no checks panel appears.

Out of frame:

- [ ] Cover the camera (a hand or a lens cap) for 20 seconds after calibration. The "VIDEO TOO DARK" notice from section 14 appears, the panel says the checks are on hold because the picture is too dark or too blurry, **no** "We can't see you" banner appears, and a CAMERA ISSUE "VIDEO UNUSABLE" incident is listed. The warnings counter does not change.
- [ ] Step out of frame for 2 seconds and come back. Nothing appears.
- [ ] Step out of frame for 4 seconds. The banner "We can't see you. Please return to the camera view." appears at the top, the counter shows 1/5, and one beep plays. Click through it: it does not block anything.
- [ ] Come back. The banner goes away by itself. An OUT OF FRAME incident with the right length is listed, with the hedged reason.
- [ ] Leave again within 10 seconds of the first alert. The second alert comes only once 10 seconds have passed since the first, and the counter shows 2/5.
- [ ] Leave six separate times. The counter stops at 5/5, says the limit has been reached, and **the interview carries on**. Nothing ends, locks or fails.
- [ ] Move so that only half your face is in the picture, or your face sits against an edge, for 4 seconds. It counts as out of frame.
- [ ] Press the beep switch to "Beep off". The next alert shows the banner and plays no sound.
- [ ] Switch to another tab for 20 seconds, then come back. No alert, no incident. Step out of frame while the other tab is showing: still no alert.
- [ ] Press Pause, step out of frame for 10 seconds, press Resume. No alert.
- [ ] Block the camera in the browser, press Start, and read the message. Later start a session. A CAMERA ACCESS DENIED incident is listed at T+00:00, and the counter did not change.
- [ ] Unplug a USB camera during a session (or close a laptop privacy shutter). The existing "SIGNAL LOST" message appears and a CAMERA DISCONNECTED (or CAMERA PAUSED) incident is listed.
- [ ] Make the tracking model fail to load (for example, in a preview build, rename `public/models/face_landmarker.task` in `dist`), press Start, and read the message. Put the file back, start a session, and check a TRACKING MODEL NOT LOADED incident is listed. If you never start a session, nothing is recorded (it is only kept in memory until a session begins).

Possible phone use. Write down in section 15 what happened each time, including when it did **not** alert:

- [ ] Calibrate looking at the screen. Then talk and look around naturally for 2 minutes. No phone-use incident. The status stays "WATCHING".
- [ ] **Think while looking up** (to the ceiling or up and away) for 5 to 10 seconds, five times. **No incident**, and the status never reaches "A PATTERN IS BUILDING".
- [ ] Put a phone flat below the camera (on the keyboard or desk). Look at it for about 10 seconds, look back at the screen for 3 seconds, and do it again. The status goes to "A PATTERN IS BUILDING", then a POSSIBLE PHONE USE incident appears after the second episode, once. Its reason says "pattern consistent with reading from a screen" near "a spot below the camera" and ends with "For human review". The signals list shows `gaze` and `head-pose`. Write down how many seconds each part took.
- [ ] Put the phone beside the laptop, on your right, and repeat. Then on your left. The reason says "beside the laptop". Write down whether it fired, and how much your head turned.
- [ ] Look down at the keyboard while typing for 30 seconds. Write down whether it flagged. It should not, but typing posture is one of the known false-positive causes.
- [ ] Look at a second monitor, or at a paper note, in the same repeated way. It can flag. That is why notes mode exists (next step).
- [ ] Tick "This interview allows notes" and repeat the below-camera test. **No** phone-use incident, and the panel says the phone-use check is off. The out-of-frame check still works.
- [ ] If the below-camera test never produces a head-pose signal even though your gaze is clearly down, the head pitch sign may be flipped on your camera. Write it in section 15. Do not change the setting without telling the developer.
- [ ] Mark an incident "Reviewed, no concern". The button shows as pressed, the incident says "Reviewed by the interviewer: no concern.", and the report page says the same. Undo works.
- [ ] Turn "Save a small snapshot" on. Each OUT OF FRAME and POSSIBLE PHONE USE incident has a small picture in the report (and none with it off). In DevTools, Application, IndexedDB, `fovea-session` (version 3), `incidents`, the pictures are small (longest side 160 px). After more than 10 incidents only the newest 10 keep a picture, and the older ones keep their text.
- [ ] **Object check, the model loads only from this site.** Tick "Also look for a phone-shaped object" and start a session. In the Network tab there is one request for `/models/efficientdet_lite0.tflite` from this site (about 4.4 MB) and no request to any other site. With the option unticked that file is never requested. No PHONE-OBJECT CHECK UNAVAILABLE incident appears.
- [ ] **Phone in frame, looking at the screen.** With the object check on, hold a phone upright in the picture, 40 to 60 cm from the camera, for 15 seconds while you look at the screen. **No incident** (the object alone never fires), and the phone-use status stays "WATCHING".
- [ ] **Phone in frame, below the camera.** Put the phone on the keyboard or desk so it is visible at the bottom of the picture. Repeat the below-camera test from above (look at it about 10 seconds, look up for 3, repeat). The POSSIBLE PHONE USE incident that appears lists `phone-shaped-object` among its signals. Write down its strength and whether the incident came sooner or at all, compared with the same test with the phone out of frame.
- [ ] **Phone out of frame, or low.** Put the phone flat on the desk below the picture, then hold it low and partly out of the picture. The object signal is expected to be 0 or low: small phones are often missed. Write down what you see. A phone clearly in the picture with an object strength of 0 is worth a line in section 15.
- [ ] **Cost and freeze on first run.** The detector uses the CPU delegate only, because the GPU delegate paused the page for about 2.4 s on its first call in a headless run. Compare the frame rate in the telemetry panel with the object check on and off, for a minute each. Watch the start of the calibration: if the picture freezes for a second or more when the check first runs, write down how long. In the headless run the CPU delegate's first call took about 90 ms and each detection about 50 ms, so no freeze is expected.
- [ ] **Model missing.** In a preview build, rename `dist/models/efficientdet_lite0.tflite`, tick the object check and start a session. A PHONE-OBJECT CHECK UNAVAILABLE incident is listed once, and everything else keeps working.

Report, reload and wipe:

- [ ] End the session. The PDF has an "INCIDENTS FOR HUMAN REVIEW" page after the event pages, with the settings lines, each incident with time, length, signals, reason and review state, and a pointer to `docs/FALSE_POSITIVES.md`. The Session ID on that page is the report's case ID. No page or panel says or implies the candidate cheated.
- [ ] Reload the page. The incidents are listed again in the panel, and a rebuilt report includes them.
- [ ] Press Wipe session data. In DevTools the `incidents` store is empty, and the panel is gone.

Screen reader and keyboard (NVDA with Chrome, or Narrator with Edge):

- [ ] The out-of-frame sentence is read once when the banner appears, and "Camera view restored." once when it goes away. It is not read every second.
- [ ] A POSSIBLE PHONE USE flag is announced once as "Possible phone use flagged for human review." and never as a finding. A camera problem is announced once with what to do.
- [ ] The panel's status text is not read out as it changes. Moving to it with the reading keys reads the current status, the counter and the incident list.
- [ ] The incident list can be reached with Tab, and each "Reviewed, no concern" and the beep button can be used with Enter or Space. The timeline picture has a text alternative.
- [ ] The Setup checkboxes and the candidate ID box can be reached and used from the keyboard, and the consent notice is read in order.


## Stored-evidence record and report check

- [ ] Generate a report and confirm the final page is headed SESSION EVIDENCE RECORD, after the Privacy page.
- [ ] Confirm the preview's Stored-evidence check displays a PDF SHA-256 and session record hash, plus an audit-file download.
- [ ] Download the PDF and audit file. Confirm the displayed PDF hash matches `certutil -hashfile <pdf> SHA256` on Windows.
- [ ] Use Check stored evidence before and after a deliberate IndexedDB edit in a test profile. Record the result and restore the test profile afterward.
- [ ] Confirm the record explains that it is not proof, a signature or a legal chain of custody.
