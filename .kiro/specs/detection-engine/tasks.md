# Detection Engine: Tasks

- [x] 1. `sustain.ts` + tests (req 6)
- [x] 2. `reading.ts` four signals + weighted score + tests with synthetic reading sequence and a steady-gaze negative (req 1-5, 15)
- [x] 3. `darting.ts` + tests (req 7)
- [x] 4. `blinkSpike.ts` + tests (req 8)
- [x] 5. `dwell.ts` and `latency.ts` + tests (req 3, 10)
- [x] 6. `claims.ts` extraction + contradiction detection + tests (req 9)
- [x] 7. `speech/recognizer.ts` with auto-restart and fallback state (req 12-13)
- [x] 8. POSSIBLE AI READING and POSSIBLE INCONSISTENCY gating logic + tests (req 6, 11)
- [x] 9. Side-by-side contradiction quote UI (req 9)
- [x] 10. Calibration guard (req 14)
- [x] 11. Opt-in speech: unticked checkbox on Setup, no recognizer and no microphone request unless ticked, reset on wipe, never used in Demo Mode (req 16)
- [x] 12. Neutral "SPEECH: OFF" status versus the "NO TRANSCRIPT" fault status, and disabled speech rows in the Why? panel (req 12)
- [x] 13. Stop speech on pause and restart it on resume (req 17)
- [ ] 14. Run speech analysis in Chrome and Edge with a real microphone, including permission denial and the auto-restart. Speech has so far been tested only through the pure claim-extraction tests, not the recognizer.
