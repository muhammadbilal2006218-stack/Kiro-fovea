# Tracking: Tasks

- [x] 1. `modelLoader.ts` lazy load, GPU with CPU fallback, "CPU MODE" flag (req 1-2)
- [x] 2. `landmarks.ts` constants and `features.ts` EAR, iris position, head pose, combined gaze + unit tests (req 4)
- [x] 3. `blink.ts` state machine + tests (req 5)
- [x] 4. `saccades.ts` velocity segmentation + tests
- [x] 5. `baseline.ts` 10 s calibration, freeze, relative thresholds + tests (req 6-8)
- [x] 6. No-subject handling (req 9)
- [x] 7. `overlay.ts` crosshairs, contours, gaze vector (req 3)
- [x] 8. Telemetry panel: blink/min, gaze X/Y, saccades, dwell (req 10)
- [x] 9. Emit `GazeSample` stream to detectors (req 11)
