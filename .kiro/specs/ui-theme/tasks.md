# UI Theme: Tasks

- [x] 1. Tailwind theme tokens and self-hosted fonts (req 1)
- [x] 2. `CrtOverlay` scanlines and vignette, with a footer switch and `prefers-contrast` fallback (req 2)
- [x] 3. Landing, Setup and Calibration screens with state-based navigation (req 7-11). Setup holds the consent checkbox, which replaced the old consent banner (the `ConsentBanner` component was deleted).
- [x] 4. `IrisScope` and `EkgTrace` (req 3-4)
- [x] 5. `Stamp` glitch animation + reduced-motion variants (req 5-6)
- [x] 6. Dashboard grid: `SessionTimer`, `EventTimeline`, `BlinkStats`, `TelemetryPanel`, `TranscriptPanel`, `ErrorState`, `CompatNotice`; Start, Pause/Resume and End controls (req 12-13, 21)
- [x] 7. Accessibility implementation: focus management, skip link, live regions, dialog handling, switchable shortcuts, keyboard face lock, contrast calculation on the token pairs (req 14-17).
- [ ] 8. Accessibility verification (req 14-16). Not done: a screen reader pass, an automated audit (axe or Lighthouse), and measuring contrast with the CRT overlay on.
- [x] 9. `audio/` synth, mute, unlock (req 20)
- [x] 10. `demo/scenario.ts` and the demo source on the Setup screen (req 18)
- [x] 11. Keyboard shortcuts (req 19)
- [x] 12. Wipe button wiring: confirmation, reset of consent and speech choice, return to Setup (req 22)
- [ ] 13. Lazy-load model and measure load time (req 23). The model and PDF code are lazy-loaded and the first page load is about 133.5 kB (from the build output). Still to do: measure first meaningful load in a browser.
