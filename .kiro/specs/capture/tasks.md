# Capture: Tasks

- [x] 1. Scaffold Vite + React + TS + Tailwind + Vitest; folder layout per structure.md
- [x] 2. `compat.ts` feature detection and compatibility notice component
- [x] 3. `sources.ts` webcam and screen share with typed errors (req 1-4)
- [x] 4. Stream-end and device-switch handling (req 5-6, 13)
- [x] 5. `fpsGovernor.ts` pure logic + unit tests (req 8)
- [x] 6. `frameLoop.ts` rAF loop with a detached canvas and FPS/latency readout (req 7, 9). Deviation: a detached HTMLCanvasElement is used, not OffscreenCanvas, and all analysis runs on the main thread.
- [x] 7. `faceSelect.ts` largest-face default, click-to-lock, lock expiry + unit tests (req 10-11)
- [x] 8. In-theme error and "no tab audio" states in UI (req 3-5). The "no tab audio" note appears only when speech analysis is on.
- [x] 9. `watchPermission` and `requestCameraAccess` for the Setup screen (req 14-15)
- [x] 10. Request audio only when the user opted in to speech analysis (req 1)
- [x] 11. Keyboard face lock: "Lock next face" and "Release lock" buttons next to click-to-lock (req 16)
- [ ] 12. Test on real hardware: webcam, camera switching, permission denial, unplugging the camera, and sharing a Zoom or Teams window and tab (see docs/VERIFICATION.md). Everything in this spec has so far been verified by unit tests of the pure parts and by type-check and build only.
- [x] 13. Request shared screen audio only when speech analysis is on, and show the "NO TAB AUDIO" note and the degraded-mode entry only then (req 2-3)
- [x] 14. `frameQuality.ts` (`measureFrame`, `measureSample`, `classifyQuality`, `QualityTracker`, `applyQualityEvents`, debug helpers) with tests in five files: the metrics and the grid scaling, every limit boundary (enter and exit), the tracker timing and sample counts, synthetic pictures, and threshold-crossing noise (req 17-19, 24, 27-28). The tests were checked against six deliberate mistakes in the limits and fail for each.
- [x] 15. Wire the guard into `App.tsx`: sample at about 2 Hz from the frame the loop already has, notice on Calibration and Dashboard, polite announcement, no evidence or alerts while bad, `Engine.reset()` on entry, per-tick sample clearing, calibration restart, gap-free timeline, intervals in the session meta (req 20-25). Verified by type-check and build only.
- [x] 16. Cover line in `buildReport.ts` (`qualityLine`, `qualityTotals`) with tests (req 26).
- [ ] 17. Tune and check on a real webcam: dim light, lens covered, defocused view, a shared minimized window, and that normal lighting never shows a notice (docs/VERIFICATION.md section 14). The thresholds are starting values that have only been checked against synthetic pixels.
- [x] 18. Accuracy pass: metrics used together, wider exit limits, sample-count and 1.0 s gap rules, capture at 256x144 averaged to the 64x36 grid, dev-only debug output (req 17-19, 27-28).
