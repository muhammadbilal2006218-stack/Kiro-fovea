# 3-minute video outline

Goal: show the product working, then show that Kiro shaped how it was built. Keep the responsible-use point in the first minute.

Total target: 3:00. Record the screen at 1080p with the system volume captured, so the alert sound is heard.

| Time | Section | Show | Voiceover |
|---|---|---|---|
| 0:00-0:15 | Hook | Title card "FOVEA", then the app in Demo Mode. | "Remote interviews have a blind spot. Is the candidate reading from a hidden script? Fovea watches eye movement, blinks and speech to flag that, in the browser, with nothing uploaded." |
| 0:15-0:35 | Responsible use | Consent screen. Highlight the sentence about indicators, not proof. | "Fovea reports probabilistic indicators, not proof. Everyone must agree first, and a human makes the decision. The report says this on every page." |
| 0:35-1:35 | Demo | Press Demo mode. Narrate along [docs/DEMO_SCRIPT.md](DEMO_SCRIPT.md): calibration, yellow, red, AI DETECTED stamp (about 0:26 in the demo), contradiction quotes, FALSE stamp (about 0:40). Open Why?. | "It first learns this person's own baseline. Reading shows up as a sawtooth: slow sweep right, quick snap back. Confidence climbs, and the alert fires only above 75% when two kinds of signal agree. Then a contradiction and darting eyes together trigger FALSE. The Why panel shows every contribution, so the score is explainable." |
| 1:35-2:00 | Report | The PDF preview: cover, trust score and formula, timeline, an event page, the limitations page. | "At the end it builds a forensic PDF, offline. Trust score with its formula, a timeline with flagged moments, annotated photos with exact percentages, and plain-English reasons." |
| 2:00-2:35 | How Kiro built this | Split screen: `.kiro/specs`, `.kiro/steering`, `.kiro/hooks`, then the test list. | "I wrote seven specs first with EARS acceptance criteria, and steering files for ethics, stack, structure and visual style. Those criteria became tests. For example, no snapshot below 75%, checked at 74.99 and 75.01. Steering turned into guard scripts. The no-network rule and the color-token rule are hooks that run on save and before each commit." |
| 2:35-2:50 | Privacy and honesty | Network tab quiet after load. Limitations section of the README. | "The model is served from the same origin, with no CDN. One caveat: Chrome's speech recognition is an online service, so the app says so and runs on visual signals alone if you decline. Thresholds are tuned on synthetic data and need calibration on real faces." |
| 2:50-3:00 | Close | Title card with the repo name. | "Fovea. Built in Kiro, for the Kiroween Hackathon." |

## Shots to capture

1. Consent screen, then Demo mode on.
2. Gauge passing through green, yellow and red.
3. The AI DETECTED stamp, with the glitch and sound.
4. The side-by-side contradiction quotes, then the FALSE stamp.
5. The Why? table.
6. The PDF preview, scrolling through every page type.
7. The Kiro IDE: spec files, steering files, the hook list, a hook running after a save.
8. The Network tab with no requests after load.
9. The terminal with `npm test` passing (90 tests).

## Before recording

- Rehearse the demo once. Timings can drift by a second or two.
- Check audio is unlocked, with Sound on.
- Do not show the live webcam path unless you have tested it on your hardware. The demo is the reliable path.
- Check the Network tab yourself and only claim what you see. The README says this check has not been done yet.
