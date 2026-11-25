# Evidence Capture: Tasks

- [x] 1. `types.ts` and `store.ts` with memory + IndexedDB and wipe (req 3, 6-7)
- [x] 2. `annotate.ts` frame annotation and downscale (req 1-2, 4)
- [x] 3. Image cap policy + tests (req 5)
- [x] 4. Timeline sampling (req 8)
- [x] 5. `explain.ts` plain-English reasons + tests
- [x] 6. Wipe button and confirm dialog (req 7)
- [ ] 7. Verify zero network use (req 9). Static guard passes (`npm run check:network`). Still to do: confirm in the browser Network tab.
- [x] 8. Eye close-up (`eyeBox.ts`, `eyeCrop.ts`), the strip ring (`strip.ts`), the gaze log and baseline in the store, the cap with close-ups, and wipe of all of them (req 10-17). Pure parts are unit tested (`eyeEvidence.test.ts`).
- [ ] 9. Check on a real face and webcam: close-up alignment on the eyes, the gaze arrow direction, strip timing, and that the frame loop does not slow down. The sign of the head-pose part of the gaze angles is unverified. See docs/VERIFICATION.md section 12.
