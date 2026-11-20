# PDF Report: Requirements

## Acceptance criteria (EARS)

1. WHEN the user clicks "End Session", THE system SHALL generate a PDF with jsPDF without network access.
2. THE PDF SHALL contain a cover with case ID, date, duration, input source and themed header.
3. THE PDF SHALL contain a Candidate Trust Score 0-100, computed as 100 minus time-weighted alert exposure, with the formula written out.
4. THE PDF SHALL contain a timeline chart of confidence over time with flagged moments marked.
5. THE PDF SHALL contain one section per flagged event: annotated photo, exact confidence %, timestamp, signals involved, and a plain-English explanation.
6. THE PDF SHALL contain a methodology and limitations page, including the disclaimer: probabilistic indicators, not proof; neurodivergence, vision impairment, camera position and cultural differences affect results; supports a human reviewer, never replaces one.
7. THE UI SHALL provide a Download button and a "Preview report" modal.
8. IF there are no flagged events, THEN THE report SHALL say so and still include cover, score, timeline and limitations.
9. THE report SHALL list any degraded modes active during the session (CPU mode, 15 FPS, no transcript).
