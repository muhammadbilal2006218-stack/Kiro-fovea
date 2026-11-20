# Tracking: Requirements

Eye and gaze tracking, baseline calibration, overlay.

## Acceptance criteria (EARS)

1. WHEN tracking starts, THE system SHALL lazy-load FaceLandmarker with blendshapes and transformation matrices enabled, using the GPU delegate.
2. IF GPU initialization fails, THEN THE system SHALL fall back to the CPU delegate and show "CPU MODE" in the telemetry.
3. WHEN a face is detected, THE system SHALL draw live crosshairs on both irises (landmarks 468-477), eye contours, and a gaze vector.
4. FOR EACH frame, THE system SHALL compute: eye aspect ratio per eye, blink events, normalized iris position relative to eye corners (x, y in [-1, 1]), head yaw and pitch from the transformation matrix, and a combined gaze angle.
5. WHEN a blink is detected (EAR below the subject's threshold for 2 to 8 frames), THE system SHALL increment the blink count.
6. WHEN tracking starts, THE system SHALL run a 10-second "CALIBRATING BASELINE" phase measuring blink rate and its deviation, gaze spread, and speech cadence.
7. WHILE calibrating, THE system SHALL NOT emit detector scores or alerts.
8. WHEN calibration finishes, THE system SHALL freeze the baseline and express all thresholds relative to it.
9. IF no face is detected for more than 2 seconds, THEN THE system SHALL show "NO SUBJECT" and pause detectors without resetting the baseline.
10. THE system SHALL display live blink rate per minute, gaze X/Y, saccade count and off-screen dwell time.
11. THE system SHALL emit a `GazeSample` per frame for detectors, with a timestamp supplied by the caller.
