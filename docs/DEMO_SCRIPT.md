# Demo script (under 90 seconds)

This runs Demo Mode, which needs no camera, no microphone and no second person. The timings come from running the bundled scenario through the real detectors and alert gate (`src/demo/demo.test.ts`), and they are measured from the moment you press **Start demo**. The timings have not yet been checked in a browser, so expect the real run to differ by some seconds. Everything the demo shows is simulated, and the app labels it that way.

## Before you start

- Use Chrome or Edge on desktop. Turn the volume up. Run `npm run dev` and open the page.
- Click on the page before the demo so audio is unlocked. Pressing any button on the landing page does this.
- Start from a clean session. If a session is stored from earlier, the landing and setup screens show **Review stored session**. Open it, then press **Wipe session data** and confirm. That returns you to setup.
- Optional: open DevTools, Network tab. After the page loads it should stay quiet. In Demo Mode nothing is requested.

## Script

| Time | What happens on screen | What to say |
|---|---|---|
| Before 0:00 | Landing page: press **Try demo mode**. On the setup screen, tick the consent box. Point out that the speech box is greyed out and says it is not used in demo mode. Press **Start demo**. | "Everyone being monitored must agree first, so Start stays disabled until this box is ticked. Speech analysis is off by default, and the demo never uses a microphone or camera. This is a simulated subject." |
| 0:00-0:10 | The calibration screen: a progress ring fills from 0% to 100%, with a "SIMULATED SUBJECT" label. | "For 10 seconds Fovea learns this person's own blink rate and gaze spread. Every threshold is relative to that. No scores or alerts yet." |
| 0:10 | The dashboard appears on its own. The gauge is in the green band. The timer reads about T+00:10 and the badge says DEMO (SIMULATED). | "Calibration is done. The timer, controls and panels are live." |
| 0:12 | The transcript shows "I have 5 years of experience with Python." | "Normal answering. The claim is logged for later." |
| 0:19-0:20 | The gauge turns yellow (SUSPICIOUS). The gaze trace shows a repeating sawtooth. | "The subject's eyes start sweeping left to right and snapping back, like reading lines." |
| 0:23 | The gauge turns red (ALERT). | "Confidence is high, but nothing fires yet." |
| 0:26 | **POSSIBLE AI READING** stamp with glitch and alert sound. The alerts panel shows about 89%. A red mark "1" appears on the event timeline and the list below it. Open **Why?**. | "Smoothed confidence passed 75%, and two independent signal types agree. Here is exactly what contributed." |
| 0:30-0:37 | The gauge falls back to yellow, then green. | "Back to normal. There is a 10 second cooldown between snapshots." |
| 0:39 | The transcript shows "I have 8 years of experience with Python." A red POSSIBLE INCONSISTENCY (FOR HUMAN REVIEW) box shows both quotes side by side. | "A new claim conflicts with the earlier one." |
| 0:40 | **POSSIBLE INCONSISTENCY** stamp, sound, about 82%. Mark "2" appears on the timeline. | "A contradiction alone would not fire. It coincided with gaze darting." |
| 0:47-0:58 | The gauge recovers. | "Recovery." |
| 1:00 | The report preview opens on its own. Scroll: cover, **session observation summary**, **gaze summary** (direction times, away time, scatter plot), timeline, two event pages with photos, eye close-ups and strips, methodology, privacy. In Demo Mode the face is a drawing, so the close-ups show the drawing and say nothing about real alignment. | "End of session builds a PDF on this device. (Say "offline" only after you have checked it: docs/VERIFICATION.md, section 5.) The summary gives counts, time in each band and the signals involved. There is deliberately no single score or verdict. Each event has the annotated photo, the exact percentage and a plain-English reason." |
| 1:10 | Press **Download PDF**. Close the preview, then press **Wipe session data** and confirm. | "One button erases everything and resets consent and the speech choice." |

## If something goes wrong

- **No sound**: click anywhere on the page, then check **Sound on**. Press **M** to toggle.
- **A stamp did not appear**: on the dashboard, press **1** (POSSIBLE AI READING) or **2** (POSSIBLE INCONSISTENCY) to force a scenario. These keys work only on the dashboard. It takes a few seconds to build confidence, and it still obeys the 75% rule.
- **Need to retune live**: press **D** for sliders (weights, thresholds, cooldown).
- **Demo is stuck, or you want to restart**: press **Exit demo** on the dashboard (this discards the simulated session and returns to setup), then start again. During the calibration screen, press **Cancel**.
- **Pause is greyed out**: it is not available in demo mode, because the scenario is driven by the clock.
- **Report modal did not open or you closed it**: press **Preview report**.
- **Start is disabled on setup**: either the consent box is unticked, or a stored session exists and must be wiped first. The message next to the button says which.

## Live version (optional, needs real conditions)

1. On the setup screen choose **Local webcam**. Press **Check camera** to grant access and see the camera names. Leave speech analysis unchecked unless you want it (see step 4). Tick consent, then press **Start calibration**.
2. During the 10-second calibration, look at the screen naturally and blink normally. Keep your face in frame. If the ring stays at 0%, no face is detected.
3. Put a paragraph on a second monitor, off to the side. Read it line by line at a normal pace for about 10 seconds. Expect POSSIBLE AI READING about 10 seconds in, if the thresholds suit your setup.
4. For POSSIBLE INCONSISTENCY with a contradiction, **speech analysis must be switched on at setup**. It may send microphone audio to your browser's speech service, so tell everyone involved. Say "I have 5 years of experience with Python", wait, then say "I have 8 years of experience with Python" while glancing around quickly. With speech off, POSSIBLE INCONSISTENCY can still fire from visual stress signals alone, such as fast gaze darting together with a blink spike, but there will be no contradiction quotes.
5. To show **Pause**, press it during the session. The overlay says PAUSED, the camera stays on, and **Resume** continues without recalibrating.
6. For Zoom or Teams, choose **Zoom / Teams capture** and share the call window. Click the other person's face to lock onto it. Remember the app hears only the microphone. Shared audio is requested only if speech analysis is ticked (and never analyzed), and window sharing never has audio.

The live path has not been tested on real hardware, so rehearse it before you rely on it.
