# Confidence Gauge: Requirements

## Acceptance criteria (EARS)

1. THE fusion module SHALL compute a raw confidence 0-100 from: reading score, darting score, blink-spike signal, off-camera dwell, contradiction flag, and speech latency, using a weighted noisy-OR: confidence = 100 x (1 - product of (1 - weight x signal)), each weight being a per-signal strength between 0 and 1 (the weights do not sum to 1). Independent signals SHALL reinforce each other, and no single weak signal SHALL be able to reach the Alert band on its own.
2. THE system SHALL smooth confidence with an exponential filter, alpha 0.2 by default.
3. THE gauge SHALL show bands: Green 0-39 "Normal", Yellow 40-69 "Suspicious", Red 70-100 "Alert", each with a text label.
4. WHEN smoothed confidence is above 75 AND at least two independent signal categories are active, one of them visual (visual+temporal or visual+speech), AND the relevant detector's hold condition is met (reading score high for 4 s for POSSIBLE AI READING; a contradiction or stress cluster plus a visual signal for POSSIBLE INCONSISTENCY), THE system SHALL raise an alert and request a snapshot.
5. IF the last snapshot was less than 10 seconds ago, THEN THE system SHALL NOT take another.
6. THE system SHALL NEVER request a snapshot while smoothed confidence is 75 or below.
7. THE UI SHALL provide a collapsible "Why?" panel listing each signal's live contribution in points, summing to the raw confidence.
8. THE system SHALL keep all weights and thresholds in `src/fusion/config.ts`.
9. WHEN the user presses D, THE UI SHALL toggle a hidden debug panel with sliders for weights and thresholds, applied live.
10. WHILE calibrating, THE gauge SHALL show "CALIBRATING" and no confidence value.
11. WHEN an alert fires, THE UI SHALL expose a text alternative (aria-live) describing it.
