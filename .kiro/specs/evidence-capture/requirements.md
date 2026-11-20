# Evidence Capture: Requirements

## Acceptance criteria (EARS)

1. WHEN the alert gate approves a snapshot, THE system SHALL grab the current video frame.
2. THE system SHALL draw red gaze vectors and iris rings over the eyes, and stamp timestamp and confidence % on the image.
3. THE system SHALL store an event with: id, type (AI DETECTED | FALSE), session time, confidence, contributing signals, transcript excerpt, and the annotated image.
4. THE system SHALL downscale evidence images to at most 640 px wide JPEG.
5. THE system SHALL keep at most 50 stored frames; WHEN the cap is reached, THE system SHALL drop the lowest-confidence oldest event's image and keep its metadata.
6. THE system SHALL persist events in memory and IndexedDB, and restore them on reload of the same session.
7. WHEN the user clicks "Wipe session data", THE system SHALL clear memory, IndexedDB and the confidence timeline after confirmation.
8. THE system SHALL also record a confidence timeline sample every second, capped at 4 hours of samples.
9. THE system SHALL NOT send any data over the network.
