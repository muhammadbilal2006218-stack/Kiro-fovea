# UI Theme: Requirements

Includes consent, demo mode and audio, since they are presentation-layer features.

## Acceptance criteria (EARS)

1. THE UI SHALL define all colors as Tailwind theme tokens from style.md; no raw hex outside the theme config.
2. THE UI SHALL render CRT scanlines and a vignette that do not intercept pointer events.
3. THE UI SHALL show a large circular iris-scope whose pupil dilates with detected eye openness.
4. THE UI SHALL show a scrolling EKG-style gaze trace.
5. WHEN AI DETECTED or FALSE fires, THE UI SHALL play a 600 ms glitch/RGB-split stamp animation.
6. WHILE `prefers-reduced-motion: reduce` is set, THE UI SHALL disable flicker, glitch and scrolling, and show static equivalents.
7. WHEN the app first loads, THE UI SHALL show a consent banner requiring acknowledgement before any capture starts.
8. THE UI SHALL be fully keyboard operable, with visible focus, and text alternatives for alerts.
9. THE UI SHALL keep non-decorative text at contrast >= 4.5:1.
10. WHEN Demo Mode is on, THE system SHALL replay a bundled scripted scenario covering calibration, yellow, red, AI DETECTED, FALSE and PDF in under 90 seconds without camera access.
11. THE UI SHALL provide keyboard shortcuts to force AI DETECTED and FALSE alerts.
12. THE system SHALL synthesize alert audio with the Web Audio API only, with a mute toggle, and SHALL unlock audio on the first user gesture.
13. THE UI SHALL show the browser compatibility notice for non Chrome/Edge desktop browsers.
14. THE UI SHALL provide a "Wipe session data" button.
15. First meaningful paint SHALL occur in under 3 seconds on a laptop, with the MediaPipe model lazy-loaded.
