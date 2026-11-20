# Demo script (under 90 seconds)

This runs Demo Mode, which needs no camera, no microphone and no second person. The timings come from running the bundled scenario through the real detectors and alert gate (`src/demo/demo.test.ts`). The browser run is at most a second or two off.

## Before you start

- Use Chrome or Edge on desktop. Turn the volume up. Run `npm run dev` and open the page.
- Click once on the page before the demo so audio is unlocked. Accepting the consent screen does this.
- Start from a clean session. If an old session exists, press **Wipe session data** first.
- Optional: open DevTools, Network tab. After the page loads it should stay quiet. In Demo Mode nothing is requested.

## Script

| Time | What happens on screen | What to say |
|---|---|---|
| 0:00 | Accept the consent screen. Press **Demo mode**. A banner says this is a scripted simulation. | "Everyone being monitored must agree first. This is a simulated subject. No camera or microphone is used." |
| 0:00-0:10 | Gauge reads CALIBRATING. Telemetry shows CALIBRATING BASELINE with a percentage. | "For 10 seconds Fovea learns this person's own blink rate and gaze spread. Every threshold is relative to that." |
| 0:10-0:19 | Gauge appears in the green band. Transcript shows "I have 5 years of experience with Python." at 0:12. | "Normal answering. The claim is logged for later." |
| 0:19 | Gauge turns yellow (SUSPICIOUS) at about 0:20. The gaze trace shows a repeating sawtooth. | "The subject's eyes start sweeping left to right and snapping back, like reading lines." |
| 0:23 | Gauge turns red (ALERT). | "Confidence is high, but nothing fires yet." |
| 0:26 | **AI DETECTED** stamp with glitch and alert sound. Alerts panel shows about 89%. Open **Why?**. | "Smoothed confidence passed 75%, and two independent signal types agree. Here is exactly what contributed." |
| 0:30-0:37 | Gauge falls back to yellow, then green. | "Back to normal. There is a 10 second cooldown between snapshots." |
| 0:39 | Transcript shows "I have 8 years of experience with Python." A red INCONSISTENCY INDICATOR box shows both quotes side by side. | "A new claim conflicts with the earlier one." |
| 0:40 | **FALSE** stamp, sound, about 82%. | "A contradiction alone would not fire. It coincided with gaze darting." |
| 0:47-0:58 | Gauge recovers. | "Recovery." |
| 1:00 | The report preview opens on its own. Scroll: cover, trust score and formula, timeline, two event pages with photos, methodology. | "End of session builds a PDF, offline, on this device. Each event has the annotated photo, the exact percentage, and a plain-English reason." |
| 1:10 | Press **Download PDF**. Then **Wipe session data** and confirm. | "One button erases everything." |

## If something goes wrong

- **No sound**: click anywhere on the page, then check **Sound on**. Press **M** to toggle.
- **A stamp did not appear**: with Demo Mode running, press **1** (AI DETECTED) or **2** (FALSE) to force a scenario. It takes a few seconds to build confidence, and it still obeys the 75% rule.
- **Need to retune live**: press **D** for sliders (weights, thresholds, cooldown).
- **Demo is stuck**: press **Demo mode** again (this wipes the simulated session), then start again.
- **Report modal did not open**: press **Preview report**.

## Live version (optional, needs real conditions)

1. Choose **Local webcam**. Wait 10 seconds without moving much (calibration).
2. Put a paragraph on a second monitor, off to the side. Read it line by line at a normal pace for about 10 seconds. Expect AI DETECTED about 10 seconds in, if the thresholds suit your setup.
3. For FALSE: say "I have 5 years of experience with Python", wait, then say "I have 8 years of experience with Python" while glancing around quickly.
4. For Zoom or Teams, choose **Zoom / Teams capture** and share the call window. Click the other person's face to lock onto it. Remember the app hears only the microphone.

The live path has not been tested on real hardware, so rehearse it before you rely on it.
