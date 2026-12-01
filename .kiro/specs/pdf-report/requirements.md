# PDF Report: Requirements

The report describes what was observed. It gives counts, durations and the signals involved, and deliberately gives no single score, grade, rank or verdict for a person.

## Acceptance criteria (EARS)

1. WHEN the user clicks "End session + report" (or a Demo Mode run reaches its end), THE system SHALL generate a PDF with jsPDF without making network requests for the report content.
2. THE PDF SHALL contain a cover with case ID, date, duration, input source, flagged-event count, degraded modes and a themed header.
3. THE PDF SHALL contain a "Session observation summary" page with: the number of flagged moments, split into AI DETECTED and FALSE; the time spent in each confidence band (Normal, Suspicious, Alert) as a duration and a share of observed time; and the signals involved in flagged moments, each with the number of events it contributed to and its total points.
4. THE PDF, the report UI and the report data SHALL NOT contain a single score, grade, rank, rating or pass/fail verdict for a person. In particular there SHALL be no "trust score", and the PDF text SHALL NOT contain the word "trust".
5. THE summary SHALL count only time covered by confidence samples. A gap between samples longer than 5 seconds (for example while stopped or paused) SHALL NOT count as observed time.
6. A signal SHALL count as "involved" in an event only when it contributed at least 0.5 points to that event's confidence.
7. THE PDF SHALL contain a timeline chart of confidence over time with band shading, the 75% alert threshold and flagged moments marked.
8. THE PDF SHALL contain one section per flagged event: annotated photo, exact confidence %, timestamp, signals involved, and a plain-English explanation.
9. THE PDF SHALL contain a methodology and limitations page, including the disclaimer: probabilistic indicators, not proof; neurodivergence, vision impairment, camera position and cultural differences affect results; supports a human reviewer, never replaces one.
10. THE UI SHALL provide a Download button and a "Preview report" modal.
11. IF there are no flagged events, THEN THE report SHALL say so and still include the cover, the summary (with zero counts and "No signal contributed to a flagged moment"), the timeline and the limitations.
12. THE report SHALL list any degraded modes active during the session (CPU delegate, 15 FPS, speech analysis off or no transcript, shared screen without audio).
13. WHEN the session came from Demo Mode, THE report's source line and degraded-modes list SHALL state that the data is simulated.
14. THE system SHALL start loading the report builder in the background as soon as a session begins (when calibration starts, and never on the Landing or Setup screens), and SHALL try again when the browser reports it is back online. WHEN the builder has loaded, THE report SHALL be generated without network access. IF the builder still cannot be loaded when the user ends the session, THEN THE system SHALL leave the session and its data untouched (the camera is not stopped), show an in-theme message that says why and what to do, and offer to try again.
15. THE PDF SHALL end with a "Session integrity record" page, after the methodology page. It SHALL contain the session record as a table, an audit summary (counts, first and last entry) and the first and last 8 characters of each chain link, with the session record hash first.
16. THE integrity page SHALL say: "This page lets a reviewer notice if stored events or images were changed after the session. It is generated on this device and is not signed. Anyone with access to this device could regenerate it. It is not proof of authenticity or of what the subject did." The existing disclaimer SHALL stay.
17. THE PDF text SHALL NOT contain "lied", "cheated", "proof of deception", "verified authentic" or "tamper-proof" (outside the existing disclaimer).
18. EACH event photo caption SHALL show the first 12 hex characters of the image SHA-256 ("img sha256: ...").
19. AFTER the build, THE system SHALL compute the SHA-256 of the exported PDF bytes and show it in the preview next to Download with a copy button, with the text "To check a report later, hash the PDF and compare." The PDF hash SHALL NOT be embedded in the PDF.
20. THE preview SHALL offer "Download audit file", a JSON sidecar with the record, the chain and the PDF hash. Wiping session data SHALL NOT affect a downloaded sidecar.
