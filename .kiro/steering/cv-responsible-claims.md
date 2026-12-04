---
inclusion: always
---

# CV Engine: Scientific Limits and Terminology

These rules apply to everything in `src/cv/`, to any text the engine emits, and to any UI text that presents CV output.

## What the system does
Kiro Fovea reports observable visual attention patterns from a webcam: face presence, gaze direction (approximate), blinks, head pose, and gaze/movement patterns over time.

## What the system never does
- Never claims to detect lying, dishonesty, deception, intent, or cheating.
- Never outputs a verdict such as "LIAR", "FALSE", "AI CHEATING DETECTED".
- Never presents a score as the probability of dishonesty. Every confidence value is the confidence that the observed pattern occurred, or that the measurement is reliable.

## Required terminology
Use: attention indicator, gaze deviation, possible off-screen reading, visual behavioral observation, unusual movement pattern, tracking quality.
Avoid: lie, liar, deception, dishonest, cheat, cheating, fraud, suspicious (as a verdict), guilty.

## Event rules
Every event includes: timestamp, type, supporting measurements, pattern confidence, a plain-language explanation, and a limitations statement. "Possible" is required in the name or text of any inferred pattern (e.g. possible off-screen reading).

## Measured vs interpreted
Measured values (EAR, iris ratio, yaw/pitch, durations) and heuristic interpretations (events) are separate fields. Never mix them in one field.

## Enforcement
A unit test checks product claims only: runtime strings, event text, identifiers, enum values and UI labels in `src/cv/`. It does not flag code comments, `.kiro/` or `docs/` files that explain what the system must not claim. Test files that list the banned terms are excluded by path.
