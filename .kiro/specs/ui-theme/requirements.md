# UI Theme: Requirements

Covers the visual theme, the four screens (including consent and setup), the dashboard, demo mode, audio and accessibility, since they are all presentation-layer features.

## Acceptance criteria (EARS)

### Theme
1. THE UI SHALL define all colors as Tailwind theme tokens from style.md; no raw hex outside the theme config.
2. THE UI SHALL render CRT scanlines and a vignette that do not intercept pointer events. THE user SHALL be able to switch them off, and THE UI SHALL hide them under `prefers-contrast: more`.
3. THE UI SHALL show a large circular iris-scope whose pupil dilates with detected eye openness.
4. THE UI SHALL show a scrolling EKG-style gaze trace.
5. WHEN POSSIBLE AI READING or POSSIBLE INCONSISTENCY fires, THE UI SHALL play a 600 ms glitch/RGB-split stamp animation. THE stamp text SHALL scale with the screen width and wrap onto two lines rather than overflow the video stage. Every place that names a flag (stamp, alert text, event list, photo footer, PDF) SHALL use the shared `ALERT_LABEL` map in `src/evidence/labels.ts`, and the alert announcement SHALL end with "Indicator for human review."
6. WHILE `prefers-reduced-motion: reduce` is set, THE UI SHALL disable flicker, glitch, scrolling and animated transitions, and show static equivalents.

### Screens and consent
7. THE UI SHALL have four screens, switched by state without a router: Landing, Setup, Calibration and Dashboard.
8. THE Landing screen SHALL describe what Fovea does, state that its output is indicators and not proof, summarize privacy, and offer "Begin setup" and "Try demo mode". WHEN a session is stored on the device, it SHALL offer to review it.
9. THE Setup screen SHALL show a consent checkbox, unticked by default, confirming that all participants have been informed and agree. WHILE it is unticked, THE Start button SHALL be disabled and the screen SHALL say why. No capture or demo SHALL start before it is ticked. Consent SHALL be asked again for every new session (wiping resets it).
10. THE Setup screen SHALL let the user choose the source (local webcam, Zoom / Teams capture, demo), choose a camera, check camera access and see camera and (if speech is on) microphone permission state, show the browser compatibility notice, and offer a speech-analysis checkbox that is unticked by default and disabled in demo mode. IF a session is already stored, THEN Start SHALL be disabled with an explanation.
11. WHEN a source starts, THE Calibration screen SHALL show a progress ring driven by the tracker's calibration value, say when no subject is found, and offer Cancel. WHEN the baseline is available, THE UI SHALL advance to the Dashboard on its own. Every source start (including switching camera or source) SHALL begin on the Calibration screen.

### Dashboard
12. THE Dashboard SHALL show: a session timer with a state badge; Start, Pause/Resume and "End session + report" controls; Preview report, Wipe and Sound controls; the video stage with overlay; confidence gauge; iris scope; alerts; a live event timeline; the gaze trace; blink statistics; telemetry; transcript; and the collapsible Why? panel. It SHALL use a responsive grid (one column on narrow screens, two on tablet, twelve on wide screens) and SHALL keep the video element mounted when moving between the Calibration and Dashboard screens.
13. WHEN Pause is pressed, THE UI SHALL stop analysis and speech recognition but keep the camera and the baseline. WHEN Resume is pressed, THE UI SHALL clear the live engine state and recent sample buffer before continuing, so pre-pause data cannot raise an alert. Pause SHALL be unavailable in Demo Mode.

### Accessibility
14. THE UI SHALL be fully keyboard operable with visible focus. WHEN the screen changes, THE UI SHALL move focus to the new screen's heading and update the page title. THE UI SHALL provide a skip link on the live screens, and dialogs (report preview, debug panel, wipe confirmation) SHALL close on Escape and return focus.
15. THE UI SHALL provide text alternatives for alerts (assertive live region) and SHALL announce calibration complete, pause, resume and confidence band changes politely, without announcing every tick.
16. THE UI SHALL keep non-decorative text at contrast >= 4.5:1 on its background.
17. THE UI SHALL let the user switch off the single-key shortcuts, and SHALL offer a keyboard way to lock and release a face.

### Demo mode, shortcuts and audio
18. WHEN Demo Mode is on, THE system SHALL replay a bundled scripted scenario covering calibration, yellow, red, POSSIBLE AI READING, POSSIBLE INCONSISTENCY and the PDF in under 90 seconds without camera or microphone access. Everything it shows SHALL be labeled as simulated.
19. THE UI SHALL provide keyboard shortcuts on the Dashboard to force POSSIBLE AI READING (1) and POSSIBLE INCONSISTENCY (2) scenarios, toggle debug tuning (D) and mute (M). Forced scenarios SHALL go through the same 75% gate.
20. THE system SHALL synthesize alert audio with the Web Audio API only, with a mute toggle, and SHALL unlock audio on the first user gesture.

### Other
21. THE UI SHALL show the browser compatibility notice for non Chrome/Edge desktop browsers.
22. THE UI SHALL provide a "Wipe session data" button with a confirmation. A wipe SHALL clear stored data, reset consent and the speech choice, and return to the Setup screen.
23. First meaningful paint SHOULD occur in under 3 seconds on a laptop, with the MediaPipe model lazy-loaded. (Target. Not yet measured in a browser.)
