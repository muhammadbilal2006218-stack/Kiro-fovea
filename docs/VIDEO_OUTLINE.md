# 3-minute video outline

Goal: show the product working, then show that Kiro shaped how it was built. Keep the responsible-use point in the first minute.

Total target: 3:00. Record the screen at 1080p with the system volume captured, so the alert sound is heard.

| Time | Section | Show | Voiceover |
|---|---|---|---|
| 0:00-0:15 | Hook | Title card "FOVEA", then the landing page. | "Remote interviews have a blind spot. Does the candidate's gaze resemble reading text off-screen? Fovea watches eye movement and blinks, and optionally speech, to flag a possible pattern for a human to review. Video is analyzed in the browser, with nothing uploaded." |
| 0:15-0:35 | Responsible use | The setup screen: the consent box, the speech checkbox (unchecked, off by default), and the "indicators, not proof" sentence on the landing page. | "Fovea reports probabilistic indicators, not proof. Everyone must agree first, and Start stays disabled until they do. Speech analysis is optional and off by default, because Chrome and Edge may send microphone audio to their own speech service. A human makes the decision." |
| 0:35-1:35 | Demo | Choose Try demo mode and press Start demo. Narrate along [docs/DEMO_SCRIPT.md](DEMO_SCRIPT.md): the calibration ring, yellow, red, POSSIBLE AI READING stamp (about 0:26 in the demo), contradiction quotes, POSSIBLE INCONSISTENCY stamp (about 0:40), and the event timeline filling with marks. Open Why?. | "It first learns this person's own baseline. Reading shows up as a sawtooth: slow sweep right, quick snap back. Confidence climbs, and the alert fires only above 75% when two kinds of signal agree. Then a contradiction and darting eyes together trigger POSSIBLE INCONSISTENCY. The Why panel shows every contribution, and the timeline marks each flagged moment. All of this is simulated data, and the app says so." |
| 1:35-2:00 | Report | The PDF preview: cover, the session observation summary, the gaze summary, timeline, an event page with its eye close-up, the limitations page. | "At the end it builds a PDF report on the device. (Add "offline" only if you have verified it.) There is deliberately no single score. The summary gives counts, time in each confidence band and the signals involved. Then a timeline with flagged moments, annotated photos with exact percentages, and plain-English reasons." |
| 2:00-2:35 | How Kiro built this | Split screen: `.kiro/specs`, `.kiro/steering`, `.kiro/hooks`, then the test list. | "I wrote the specs first with EARS acceptance criteria, and steering files for ethics, stack, structure and visual style. Those criteria became tests. For example, no snapshot below 75%, checked at 74.99 and 75.01. Steering turned into guard scripts. The no-network rule and the color-token rule are written as Kiro hooks (say they run only if you saw them run), and the same two checks run in a git pre-commit hook." |
| 2:35-2:50 | Privacy and honesty | The Setup privacy paragraph. The README's Privacy and Limitations sections. | "The model is served from the same origin, with no CDN. Speech is the one exception, and it is opt-in: when you enable it, the browser's speech service may receive microphone audio. Thresholds are tuned on synthetic data and need calibration on real faces." |
| 2:50-3:00 | Close | Title card with the repo name. | "Fovea. Built in Kiro, for the Kiroween Hackathon." |

## Shots to capture

1. The landing page, then the setup screen with the speech box unchecked and the consent box being ticked.
2. The calibration ring filling.
3. The gauge passing through green, yellow and red.
4. The POSSIBLE AI READING stamp, with the glitch and sound.
5. The side-by-side contradiction quotes, then the POSSIBLE INCONSISTENCY stamp.
6. The event timeline with its numbered marks, and the Why? table.
7. The PDF preview, scrolling through every page type, including the observation summary.
8. The Kiro IDE: spec files, steering files, the Agent Hooks list, and a hook running after the agent saves a file. Confirm that the hooks appear and fire first (docs/VERIFICATION.md, section 10) and only film what you actually see.
9. The terminal with `npm test` passing (262 tests at the time of writing).
10. Optional, if tested on real hardware: Pause and Resume on a live webcam.

## Before recording

- Rehearse the demo once. Timings can drift by a second or two.
- Check audio is unlocked, with Sound on.
- Do not show the live webcam path unless you have tested it on your hardware. The demo is the reliable path.
- Check the Network tab yourself and only claim what you see. The README says the check has not been done yet. With speech analysis on, the browser's speech service may send audio outside the page's own requests, so a quiet Network tab does not prove that no audio leaves the device. Do not claim it in the video.
- Do not describe the summary page as a score or rating. It has none, on purpose.
