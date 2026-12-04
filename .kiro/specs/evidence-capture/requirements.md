# Evidence Capture: Requirements

## Acceptance criteria (EARS)

1. WHEN the alert gate approves a snapshot, THE system SHALL grab the current video frame.
2. THE system SHALL draw red gaze vectors and iris rings over the eyes, and stamp timestamp and confidence % on the image.
3. THE system SHALL store an event with: id, type (POSSIBLE AI READING | POSSIBLE INCONSISTENCY), session time, confidence, contributing signals, transcript excerpt, and the annotated image.
4. THE system SHALL downscale evidence images to at most 640 px wide JPEG.
5. THE system SHALL keep at most 50 stored frames; WHEN the cap is reached, THE system SHALL drop the lowest-confidence oldest event's image and keep its metadata.
6. THE system SHALL persist events in memory and IndexedDB, and restore them on reload of the same session.
7. WHEN the user clicks "Wipe session data", THE system SHALL clear memory, IndexedDB and the confidence timeline after confirmation.
8. THE system SHALL also record a confidence timeline sample every second, capped at 4 hours of samples.
9. THE system SHALL NOT send any data over the network.

## Eye evidence (close-up, strip, gaze log)

10. WHEN the alert gate approves a snapshot, THE system SHALL, in the same synchronous frame grab as the full photo, also crop an eye close-up from the full-resolution frame (not the 640 px copy), using the bounding box of both eyes plus padding, scaled up, with iris rings and a gaze arrow drawn from the existing gaze angles in token colors.
11. IF the landmarks are missing or the eye box is degenerate (null, too few points, non-finite, or smaller than 8 px after clamping), THEN THE system SHALL store the event without a close-up, and the alert path SHALL NOT throw.
12. `eyeCropBox(landmarks, frameW, frameH, padding)` SHALL be a pure function returning a rectangle of whole pixels clamped to the frame, or null. A box flatter than 0.35 (height over width) SHALL be grown vertically around its center.
13. THE system SHALL keep a short in-memory ring of at most 5 tiny eye crops (about 160 px wide, JPEG), one about every 2 s. At a flagged moment THE system SHALL attach up to 2 crops from 1 to 6 s before, one crop at the moment, and up to 2 crops filled by timers at about 2 s and 4 s after. A timer SHALL skip its crop if the latest frame is older than 500 ms (for example while paused).
14. THE ring SHALL be cleared, and its timers cancelled, at the end of the session and on wipe. Crops attached to an event are kept with that event.
15. THE 50-image cap SHALL count the full photo and the eye close-up as separate images. WHEN the cap is exceeded, THE system SHALL drop the lowest-confidence oldest event's images (photo, close-up and strip together), repeating until the count is within the cap, and SHALL keep the event's metadata. The tiny strip crops are not counted.
16. THE system SHALL log gaze angles (session time, `ah`, `av`) at about 5 Hz after calibration, keep at most 4 hours of them, persist them in IndexedDB like the timeline, and store the calibration baseline with the session metadata so the report can compare eye-contact ratios.
17. "Wipe session data" SHALL clear the eye close-ups, the strips and the gaze log from memory and from IndexedDB.
18. THE system SHALL NOT change any detector, fusion or tracking threshold for this feature.

## Stored-evidence record

19. THE system SHALL maintain an append-only audit record of session lifecycle, alerts, stored or capped evidence and report actions, persisted on this device with the session.
20. THE system SHALL build a SHA-256-based stored-evidence record from events, images and audit entries when a report is generated. It SHALL state that this is not proof, a signature or a legal chain of custody.
21. THE system SHALL provide a later check that compares stored events and audit entries with that record, and SHALL clearly state when hashing is unavailable.
22. Wipe session data SHALL remove audit entries and stored-evidence records together with events, gaze data and incidents.
