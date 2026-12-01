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
10. THE system SHALL keep an append-only audit log of session events (session started, calibration finished, paused, resumed, source switched, alert recorded with type, confidence and time, evidence stored or dropped by the cap, report generated, report previewed or downloaded). The log SHALL hold at most 500 entries; WHEN full, THE system SHALL drop the oldest non-alert entry first. Entries SHALL NOT contain personal data.
11. THE system SHALL store the audit log in memory and in the same IndexedDB as the events, and "Wipe session data" SHALL clear it with the events.
12. THE system SHALL hash each stored image with SHA-256 (Web Crypto, no library) and chain the events in time order: link = SHA-256(previous link + canonical JSON of the event metadata and image hashes). The chain SHALL start from the case ID. The last value SHALL be the session record hash.
13. IF `crypto.subtle` is not available, THEN THE system SHALL show "hash unavailable in this browser" and continue without hashes.
14. THE integrity record SHALL be described as tamper-evident on this device only. It SHALL NOT be described as a signature, proof of authenticity or a legal chain of custody.
15. WHEN the user clicks "Re-check stored evidence", THE system SHALL recompute the chain from IndexedDB and report "matches the record" or "stored data differs from the record at event N", and SHALL say that it only compares this device's data with this device's record.
