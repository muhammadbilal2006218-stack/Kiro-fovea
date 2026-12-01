# Interview monitoring: Tasks

Ticked only when done and checked. Items that need a real person or camera stay unchecked, with a note.

- [x] 1. Spec, false-positive list, steering updates (this folder, `docs/FALSE_POSITIVES.md`, `structure.md`, `product.md`, `tech.md`).
- [x] 2. `src/monitoring/config.ts`, `types.ts` and `incidents.ts` (config with clamping, incident types, hedged wording).
- [x] 3. `outOfFrame.ts` with tests: threshold edges, timer reset, cooldown, warnings, suspension, edge and partial-face rules.
- [x] 4. `phoneUse.ts` with tests: each signal alone does not alert, combination, persistence, repeats, thinking gaze, direction-neutral rhythm, notes mode.
- [x] 5. `monitor.ts` with tests: gating (hidden, paused, bad video, calibrating), history ring, camera issues, incident lifecycle.
- [x] 6. Evidence: incidents store (DB version 3), reviewed mark, wipe, snapshot helper and retention.
- [x] 7. Report: incidents section, wording guard test.
- [x] 8. Optional object detector: loader, wrapper, fake-detector tests, and the model itself (EfficientDet-Lite0 int8, Apache-2.0; its source, size and SHA-256 are in `public/models/README.md`). Checked in a headless browser that it loads only from this site. **Still to check on a real camera:** whether it sees a real phone, its speed, and the pause when it first runs (see `docs/VERIFICATION.md`, section 16).
- [x] 9. UI: banner, panel, consent notice and options, beep, announcements, accessibility tests.
- [x] 10. `useInterviewMonitoring` hook and `App.tsx` wiring (approved list of changes only).
- [x] 11. `docs/VERIFICATION.md` section 16 and the README.
- [ ] 12. Manual checks on a real person and camera (cover the camera, step out of frame, phone below the camera, phone beside the laptop, thinking while looking up). **Not done.**
