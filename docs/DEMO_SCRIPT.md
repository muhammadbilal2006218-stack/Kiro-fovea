# Demo script (2 minutes, word for word)

This script runs Demo Mode. It needs no camera, no microphone and no second person, and it is the reliable path. Everything on screen in Demo Mode is simulated, and the app labels it that way.

The clock times below assume you press **Start demo** at exactly 0:30. The demo's own events then land at fixed offsets. These offsets were measured in one headless Edge 158 run of the production build, with the page text polled every 0.25 s. They are not a stopwatch measurement on a real display.

| Demo event | Seconds after Start demo | Script clock |
|---|---|---|
| Calibration ends, dashboard appears | 10.1 | 0:40 |
| Transcript shows "5 years" | 12.1 | 0:42 |
| Gauge turns yellow (Elevated) | 19.8 | 0:50 |
| Gauge turns red (Alert) | 23.1 | 0:53 |
| POSSIBLE AI READING stamp | 26.7 | 0:57 |
| Contradiction box and "8 years" in the transcript | 39.1 | 1:09 |
| POSSIBLE INCONSISTENCY stamp | about 40 | about 1:10 |
| Report preview opens on its own | 60.7 | 1:31 |

## Before you start

- Use Chrome or Edge on desktop. Turn the volume up. Run `npm run dev` (or `npm run build && npm run preview`) and open the page.
- Click on the page once before you begin so audio is unlocked.
- Start from a clean session. If the landing screen offers **Review stored session**, open it, press **Wipe session data** and confirm.
- Practice the click path: **Try demo mode**, tick the consent box, **Start demo**. That is three clicks, and the consent box cannot be skipped.
- Rehearse once with a timer. Expect drift of a second or two.

## Script

Say the quoted words. Do the action in the middle column. Times are the script clock.

| Time | Section | On screen and action | Say |
|---|---|---|---|
| 0:00 to 0:15 | Problem | Landing page. | "Remote interviews have a blind spot. Is the candidate thinking, or reading an answer from another screen? Fovea watches gaze and blinks, in the browser, and flags a possible pattern for a human to review." |
| 0:15 to 0:30 | Consent | Press **Try demo mode**. On Setup, point at the speech box, then tick the consent box. | "Everyone must agree first, so Start stays disabled until this box is ticked. Speech is off by default, and this demo never touches a camera or microphone. The subject is simulated." |
| 0:30 to 0:40 | Calibration | Press **Start demo** at 0:30. The ring fills. | "For ten seconds Fovea learns this person's own blink rate and gaze spread. Every threshold after this is relative to them." |
| 0:40 to 0:50 | Normal behavior | The dashboard appears. The gauge is green. The transcript shows "5 years". | "Calibration is done. The gauge is green. The subject answers normally, says five years of Python, and Fovea logs the claim." |
| 0:50 to 0:57 | Reading from a second screen | The gauge goes yellow, then red. The gaze trace shows a repeating sweep. | "Now the subject reads from a second screen. The eyes drift one way, then snap back. The gauge climbs." |
| 0:57 to 1:09 | Alert and Why? | The POSSIBLE AI READING stamp and sound. Open **Why?** straight after the stamp. | "Above seventy-five percent, with two kinds of signal agreeing: possible AI reading. The Why panel lists every signal and its points. It is a possible pattern, not proof." |
| 1:09 to 1:30 | Second alert | The contradiction box shows both quotes. The POSSIBLE INCONSISTENCY stamp follows. The gauge recovers. | "Later a new claim contradicts the first, together with darting eyes: possible inconsistency, for human review. There is no score for the person. Only these moments, and the reasons." |
| 1:30 to 1:50 | PDF with close-ups | The report preview opens by itself at about 1:31. Scroll slowly past the cover, the gaze summary, and one event page with the eye close-up and the before, during and after strip. | "The report is built on this device. Each flagged moment has an annotated photo, an eye close-up with before, during and after crops, the exact percentage, and a plain-English reason. In this demo the face is a drawing." |
| 1:50 to 2:00 | Limitations | Close the preview. Leave the dashboard on screen. | "Limits: thresholds are tuned on synthetic data, and lighting, camera position and neurodivergence change results. A human decides." |

That is about 250 spoken words (counted by hand). Pause for the alert sounds. If you run long, drop the sentence about the transcript in the 0:40 row first.

## If the live path fails, use Demo Mode

The live webcam path has not been tested on real hardware. If a camera, a permission prompt, a shared window or the lighting gives trouble at any point, go back to the landing page and use Demo Mode: **Try demo mode**, tick consent, **Start demo**. Say: "The live camera is being difficult, so here is the same flow on a scripted subject." Do not present Demo Mode as a live capture.

If you need the finished report without waiting, open [docs/example-report-demo.pdf](example-report-demo.pdf). It was exported from a Demo Mode run of the production build. It contains simulated data only, and the cover says so.

## If something goes wrong

- **No sound**: click anywhere on the page, then check **Sound on**. Press **M** to toggle.
- **A stamp did not appear**: on the dashboard, press **1** (POSSIBLE AI READING) or **2** (POSSIBLE INCONSISTENCY) to force a scenario. These keys work only on the dashboard. It still obeys the 75% rule, and the event is labeled MANUAL SCENARIO.
- **Need to retune live**: press **D** for sliders (weights, thresholds, cooldown).
- **Demo is stuck, or you want to restart**: press **Exit demo** on the dashboard (this discards the simulated session and returns to setup), then start again. During the calibration screen, press **Cancel**.
- **Pause is greyed out**: it is not available in Demo Mode, because the scenario is driven by the clock.
- **Report preview did not open or you closed it**: press **Preview report**.
- **Start is disabled on setup**: either the consent box is unticked, or a stored session exists and must be wiped first. The message next to the button says which.

## Optional live version (needs real conditions and a rehearsal)

Do not use this in a timed demo unless you have rehearsed it on the machine you will present on. The reading direction the detector expects has not been checked on a real person (see the known issue in `.kiro/steering/gaze-convention.md`), so the live second-screen beat may not fire. These positions are a starting point and have not been measured. Calibration and the video quality notice will tell you if they do not suit your room.

**Fixed laptop position**

- Put the laptop on a desk, not on your lap. Open the lid to about 100 degrees.
- Raise the laptop (a few books) until the camera is level with your eyes.
- Sit about 60 cm from the screen, centered, with your whole face and both eyes in frame.
- Put the second screen directly beside the laptop at the same height, close enough that you must turn your eyes sideways but not your head. Do not move either screen after calibration.

**Lighting**

- Light your face from the front: a lamp behind or beside the laptop, pointing at you. Keep the ceiling light on.
- Keep windows and bright lamps out of the frame behind you. A single lamp at one side makes a dim half-face.
- Do not change the lighting during the run.

**Exact text to read**

Put this on the second screen, in a large font, in 5 to 7 lines:

> The committee reviewed the proposal on Tuesday and asked for three changes. First, the budget needed a clearer breakdown of travel costs. Second, the timeline had to show when each review would take place. Third, the summary should state the expected result in one sentence. After a short discussion, the team agreed to send a revised version by the end of the week.

**Steps**

1. On Setup choose **Local webcam**. Press **Check camera**. Leave speech analysis unchecked. Tick consent. Press **Start calibration**.
2. During the 10-second calibration, look at the laptop screen naturally and blink normally. If the ring stays at 0%, no face is found, or the picture is too dark or too blurry.
3. Face the laptop and talk or look around for about 20 seconds. The gauge should stay green.
4. Read the paragraph on the second screen line by line at a normal pace, then read it again. Expect POSSIBLE AI READING after some seconds of reading, if the thresholds suit your setup.
5. For a contradiction, speech analysis must be switched on at setup. It may send microphone audio to your browser's speech service, so tell everyone involved. Say "I have 5 years of experience with Python", wait, then say "I have 8 years of experience with Python" while glancing around quickly. With speech off, POSSIBLE INCONSISTENCY can still fire from visual stress signals alone, but there will be no quotes.
6. To show **Pause**, press it during the session. The camera stays on, and **Resume** continues without recalibrating.
7. For Zoom or Teams, choose **Zoom / Teams capture** and share the call window. Click the other person's face to lock onto it. The app hears only the microphone, and window sharing has no audio.
