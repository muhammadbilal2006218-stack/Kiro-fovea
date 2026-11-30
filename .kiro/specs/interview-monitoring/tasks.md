# Interview monitoring: Tasks

Ticked only when done and checked. Items that need a real person or camera stay unchecked, with a note.

- [x] 1. Spec, false-positive list, steering updates (this folder, `docs/FALSE_POSITIVES.md`, `structure.md`, `product.md`, `tech.md`).
- [x] 2. `src/monitoring/config.ts`, `types.ts` and `incidents.ts` (config with clamping, incident types, hedged wording).
- [x] 3. `outOfFrame.ts` with tests: threshold edges, timer reset, cooldown, warnings, suspension, edge and partial-face rules.
- [x] 4. `phoneUse.ts` with tests: each signal alone does not alert, combination, persistence, repeats, thinking gaze, direction-neutral rhythm, notes mode.
- [x] 5. `monitor.ts` with tests: gating (hidden, paused, bad video, calibrating), history ring, camera issues, incident lifecycle.
- [x] 6. Evidence: incidents store (DB version 3), reviewed mark, wipe, snapshot helper and retention.
- [x] 7. Report: incidents section, wording guard test.
- [ ] 8. Optional object detector. Done: loader, wrapper and fake-detector tests. **Not done:** the model file (efficientdet_lite0.tflite, about 4.4 MB) is not in the repository. Needs the owner's approval to download, then a browser check of its speed and accuracy.
- [x] 9. UI: banner, panel, consent notice and options, beep, announcements, accessibility tests.
- [x] 10. `useInterviewMonitoring` hook and `App.tsx` wiring (approved list of changes only).
- [x] 11. `docs/VERIFICATION.md` section 16 and the README.
- [ ] 12. Manual checks on a real person and camera (cover the camera, step out of frame, phone below the camera, phone beside the laptop, thinking while looking up). **Not done.**
