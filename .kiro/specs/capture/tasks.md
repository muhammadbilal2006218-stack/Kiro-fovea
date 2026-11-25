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
